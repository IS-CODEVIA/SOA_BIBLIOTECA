import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { Loan, LoanStatus } from './entities/loan.entity';
import { CreateLoanDto } from './dto/create-loan.dto';
import { RedisService } from '../redis/redis.service';

const CATALOG_URL = process.env.CATALOG_SERVICE_URL ?? 'http://localhost:3001';
const MEMBERS_URL = process.env.MEMBERS_SERVICE_URL ?? 'http://localhost:3002';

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

      const loan = this.loansRepository.create({
        bookId: dto.bookId,
        memberId: dto.memberId,
        status: LoanStatus.ACTIVO,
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

  // TODO: implementar POST /loans/:id/return -> marca devuelto,
  // llama a catalog-service /release y publica "prestamo.devuelto".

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
