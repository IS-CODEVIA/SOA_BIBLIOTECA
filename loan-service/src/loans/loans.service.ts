import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { Loan, LoanStatus } from './entities/loan.entity';
import { CreateLoanDto } from './dto/create-loan.dto';
import { RedisService } from '../redis/redis.service';

const CATALOG_URL = process.env.CATALOG_SERVICE_URL ?? 'http://localhost:3001';
const MEMBERS_URL = process.env.MEMBERS_SERVICE_URL ?? 'http://localhost:3002';
// Duración del préstamo en días, configurable por entorno.
const LOAN_DURATION_DAYS = Number(process.env.LOAN_DURATION_DAYS ?? 14);

@Injectable()
export class LoansService {
  private readonly logger = new Logger(LoansService.name);

  constructor(
    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,
    private readonly httpService: HttpService,
    private readonly redisService: RedisService,
  ) {}

  findAll(): Promise<Loan[]> {
    return this.loansRepository.find();
  }

  async findOne(id: string): Promise<Loan> {
    const loan = await this.loansRepository.findOne({ where: { id } });
    if (!loan) throw new NotFoundException(`Préstamo ${id} no encontrado`);
    return loan;
  }

  /**
   * Orquestación (Saga por orquestación) del proceso "crear préstamo":
   *  1. Valida elegibilidad del socio (REST -> members-service)
   *  2. Valida y reserva el ejemplar (REST -> catalog-service)
   *  3. Confirma el préstamo incrementando el contador del socio
   *  4. Persiste el préstamo localmente
   *  5. Publica el evento "prestamo.creado" en Redis
   *
   * Compensación: si el paso 3 o 4 falla luego de reservar el ejemplar
   * en el paso 2, se libera el ejemplar (rollback) para no dejar el
   * catálogo inconsistente.
   *
   * TODO: mover esta lógica a una máquina de estados explícita (o a un
   * orquestador de Sagas dedicado) y agregar reintentos/idempotencia.
   */
  async create(dto: CreateLoanDto): Promise<Loan> {
    const eligibility = await this.checkMemberEligibility(dto.memberId);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        `Socio no elegible para préstamo: ${eligibility.reason}`,
      );
    }

    await this.reserveBookCopy(dto.bookId);

    try {
      await this.confirmMemberLoan(dto.memberId);

      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + LOAN_DURATION_DAYS);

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
      });

      return saved;
    } catch (error) {
      this.logger.error(
        `Fallo confirmando préstamo, ejecutando compensación (release copy): ${error}`,
      );
      await this.releaseBookCopy(dto.bookId);
      throw new BadRequestException(
        'No se pudo confirmar el préstamo, la operación fue revertida',
      );
    }
  }

  /**
   * Devolución de un préstamo:
   *  1. Valida que el préstamo exista y esté activo
   *  2. Marca el préstamo como devuelto con su returnDate
   *  3. Libera el ejemplar en catalog-service (REST síncrono)
   *  4. Publica el evento "prestamo.devuelto" en Redis
   *
   * El decremento de activeLoans del socio ocurre de forma asíncrona:
   * members-service consume "prestamo.devuelto" desde Redis.
   */
  async returnLoan(id: string): Promise<Loan> {
    const loan = await this.findOne(id);
    if (loan.status !== LoanStatus.ACTIVO) {
      throw new BadRequestException(
        `El préstamo ${id} no está activo (estado actual: ${loan.status})`,
      );
    }

    loan.status = LoanStatus.DEVUELTO;
    loan.returnDate = new Date();
    const saved = await this.loansRepository.save(loan);

    // Devolución fuera de plazo: el socio queda moroso en members-service.
    if (saved.dueDate && saved.returnDate > saved.dueDate) {
      await this.markMemberDelinquent(saved.memberId);
    }

    try {
      await this.releaseBookCopy(loan.bookId);
    } catch (error) {
      // La devolución local ya quedó registrada; la liberación del
      // ejemplar se reintentará vía el evento consumido por catalog-service.
      this.logger.warn(
        `No se pudo liberar el ejemplar ${loan.bookId} vía REST: ${error}`,
      );
    }

    await this.redisService.publish('prestamo.devuelto', {
      loanId: saved.id,
      bookId: saved.bookId,
      memberId: saved.memberId,
      returnDate: saved.returnDate,
    });

    return saved;
  }

  /**
   * Revisión de mora: recorre los préstamos activos con dueDate vencida,
   * marca a cada socio como "moroso" en members-service y publica el
   * evento "prestamo.vencido". Pensado para invocarse periódicamente
   * (cron externo o manualmente vía POST /loans/check-overdue).
   */
  async checkOverdueLoans(): Promise<{ overdue: number; loans: Loan[] }> {
    const now = new Date();
    const activeLoans = await this.loansRepository.find({
      where: { status: LoanStatus.ACTIVO },
    });
    const overdueLoans = activeLoans.filter(
      (loan) => loan.dueDate && loan.dueDate < now,
    );

    for (const loan of overdueLoans) {
      await this.markMemberDelinquent(loan.memberId);
      await this.redisService.publish('prestamo.vencido', {
        loanId: loan.id,
        bookId: loan.bookId,
        memberId: loan.memberId,
        dueDate: loan.dueDate,
      });
    }

    return { overdue: overdueLoans.length, loans: overdueLoans };
  }

  private async markMemberDelinquent(memberId: string) {
    try {
      await firstValueFrom(
        this.httpService.patch(`${MEMBERS_URL}/members/${memberId}/mark-delinquent`),
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo marcar como moroso al socio ${memberId}: ${error}`,
      );
    }
  }

  private async checkMemberEligibility(memberId: string) {
    const { data } = await firstValueFrom(
      this.httpService.get(`${MEMBERS_URL}/members/${memberId}/eligibility`),
    );
    return data as { eligible: boolean; reason?: string };
  }

  private async reserveBookCopy(bookId: string) {
    await firstValueFrom(
      this.httpService.patch(`${CATALOG_URL}/books/${bookId}/reserve`),
    );
  }

  private async releaseBookCopy(bookId: string) {
    await firstValueFrom(
      this.httpService.patch(`${CATALOG_URL}/books/${bookId}/release`),
    );
  }

  private async confirmMemberLoan(memberId: string) {
    await firstValueFrom(
      this.httpService.patch(`${MEMBERS_URL}/members/${memberId}/increment-loans`),
    );
  }
}
