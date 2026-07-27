import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  RequestTimeoutException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';
import { AxiosError } from 'axios';
import { Loan, LoanStatus } from './entities/loan.entity';
import { CreateLoanDto } from './dto/create-loan.dto';
import { paginatedResponse, PaginationQueryDto } from './dto/pagination.dto';
import { RedisService } from '../redis/redis.service';

const CATALOG_URL = process.env.CATALOG_SERVICE_URL ?? 'http://localhost:3001';
const MEMBERS_URL = process.env.MEMBERS_SERVICE_URL ?? 'http://localhost:3002';
const DUE_DATE_DAYS = Number(process.env.DUE_DATE_DAYS ?? 14);
const REQUEST_TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS ?? 5000);

@Injectable()
export class LoansService {
  private readonly logger = new Logger(LoansService.name);

  constructor(
    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,
    private readonly httpService: HttpService,
    private readonly redisService: RedisService,
  ) {}

  async findAll(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const [data, total] = await this.loansRepository.findAndCount({
      skip: (page - 1) * limit,
      take: limit,
      order: { loanDate: 'DESC' },
    });
    return paginatedResponse(data, total, page, limit);
  }

  async create(dto: CreateLoanDto): Promise<Loan> {
    const eligibility = await this.callWithTimeout(
      this.checkMemberEligibility(dto.memberId),
      'members-service:eligibility',
    );
    if (!eligibility.eligible) {
      throw new BadRequestException(
        `Socio no elegible para préstamo: ${eligibility.reason}`,
      );
    }

    await this.callWithTimeout(
      this.reserveBookCopy(dto.bookId),
      'catalog-service:reserve',
    );

    try {
      await this.callWithTimeout(
        this.confirmMemberLoan(dto.memberId),
        'members-service:increment-loans',
      );

      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + DUE_DATE_DAYS);

      const loan = this.loansRepository.create({
        bookId: dto.bookId,
        memberId: dto.memberId,
        status: LoanStatus.ACTIVO,
        dueDate,
      });
      const saved = await this.loansRepository.save(loan);

      await this.redisService.publish('prestamo.creado', {
        loanId: saved.id,
        bookId: saved.bookId,
        memberId: saved.memberId,
        dueDate: saved.dueDate?.toISOString(),
      });

      return saved;
    } catch (error) {
      this.logger.error(
        `Fallo confirmando préstamo, ejecutando compensación (release copy): ${error}`,
      );
      await this.safeReleaseBookCopy(dto.bookId);

      const cancelledLoan = this.loansRepository.create({
        bookId: dto.bookId,
        memberId: dto.memberId,
        status: LoanStatus.CANCELADO,
      });
      await this.loansRepository.save(cancelledLoan);

      throw new BadRequestException(
        'No se pudo confirmar el préstamo, la operación fue revertida',
      );
    }
  }

  async returnLoan(id: string): Promise<Loan> {
    const loan = await this.loansRepository.findOne({ where: { id } });
    if (!loan) {
      throw new NotFoundException(`Préstamo ${id} no encontrado`);
    }
    if (loan.status === LoanStatus.DEVUELTO) {
      throw new BadRequestException(`El préstamo ${id} ya fue devuelto`);
    }
    if (loan.status === LoanStatus.CANCELADO) {
      throw new BadRequestException(`El préstamo ${id} está cancelado`);
    }

    await this.callWithTimeout(
      this.releaseBookCopy(loan.bookId),
      'catalog-service:release',
    );

    const isOverdue = loan.dueDate && new Date() > new Date(loan.dueDate);
    if (isOverdue) {
      try {
        await this.callWithTimeout(
          this.markMemberDelinquent(loan.memberId),
          'members-service:mark-delinquent',
        );
      } catch (err) {
        this.logger.warn(
          `No se pudo actualizar estado del socio ${loan.memberId} a moroso: ${err}`,
        );
      }
    }

    if (!isOverdue) {
      try {
        await this.callWithTimeout(
          this.decrementMemberLoans(loan.memberId),
          'members-service:decrement-loans',
        );
      } catch (err) {
        this.logger.warn(
          `No se pudo decrementar préstamos del socio ${loan.memberId}: ${err}`,
        );
      }
    }

    loan.status = LoanStatus.DEVUELTO;
    loan.returnDate = new Date();
    const saved = await this.loansRepository.save(loan);

    await this.redisService.publish('prestamo.devuelto', {
      loanId: saved.id,
      bookId: saved.bookId,
      memberId: saved.memberId,
      returnDate: saved.returnDate.toISOString(),
      wasOverdue: !!isOverdue,
    });

    return saved;
  }

  private async callWithTimeout<T>(
    promise: Promise<T>,
    label: string,
  ): Promise<T> {
    try {
      return await promise;
    } catch (error) {
      if (error instanceof TimeoutError) {
        this.logger.error(`Timeout llamando a ${label}`);
        throw new RequestTimeoutException(
          `El servicio ${label.split(':')[0]} no respondió a tiempo`,
        );
      }
      if (error instanceof AxiosError) {
        const status = error.response?.status;
        const data = error.response?.data;
        this.logger.error(`Error HTTP ${status} en ${label}: ${JSON.stringify(data)}`);

        if (!error.response) {
          throw new RequestTimeoutException(
            `No se pudo conectar con ${label.split(':')[0]}: red no disponible`,
          );
        }

        if (status && status >= 400 && status < 500) {
          const message =
            (data as Record<string, unknown>)?.message ??
            `Error del servicio ${label.split(':')[0]}`;
          throw new BadRequestException(
            Array.isArray(message) ? (message as string[]).join(', ') : (message as string),
          );
        }
        throw new BadRequestException(
          `Error del servicio ${label.split(':')[0]}: código ${status}`,
        );
      }
      throw error;
    }
  }

  private async checkMemberEligibility(memberId: string) {
    const { data } = await firstValueFrom(
      this.httpService
        .get(`${MEMBERS_URL}/members/${memberId}/eligibility`)
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
    return data as { eligible: boolean; reason?: string };
  }

  private async reserveBookCopy(bookId: string) {
    await firstValueFrom(
      this.httpService
        .patch(`${CATALOG_URL}/books/${bookId}/reserve`)
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  private async releaseBookCopy(bookId: string) {
    await firstValueFrom(
      this.httpService
        .patch(`${CATALOG_URL}/books/${bookId}/release`)
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  private async confirmMemberLoan(memberId: string) {
    await firstValueFrom(
      this.httpService
        .patch(`${MEMBERS_URL}/members/${memberId}/increment-loans`)
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  private async decrementMemberLoans(memberId: string) {
    await firstValueFrom(
      this.httpService
        .patch(`${MEMBERS_URL}/members/${memberId}/decrement-loans`)
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  private async markMemberDelinquent(memberId: string) {
    await firstValueFrom(
      this.httpService
        .patch(`${MEMBERS_URL}/members/${memberId}/status`, {
          status: 'moroso',
        })
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  private async safeReleaseBookCopy(bookId: string) {
    try {
      await this.releaseBookCopy(bookId);
    } catch (error) {
      this.logger.error(
        `Compensación: no se pudo liberar el ejemplar ${bookId}: ${error}`,
      );
    }
  }
}
