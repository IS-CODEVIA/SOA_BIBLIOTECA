import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { AxiosError } from 'axios';
import { firstValueFrom, Observable } from 'rxjs';
import { Loan, LoanStatus } from './entities/loan.entity';
import { CreateLoanDto } from './dto/create-loan.dto';
import { RedisService } from '../redis/redis.service';
import {
  PaginatedResult,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto';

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

  async findAll({
    page,
    limit,
  }: PaginationQueryDto): Promise<PaginatedResult<Loan>> {
    const [data, total] = await this.loansRepository.findAndCount({
      skip: (page - 1) * limit,
      take: limit,
      order: { loanDate: 'DESC' },
    });
    return { data, total, page, limit };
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
   * catálogo inconsistente. El intento fallido se persiste con estado
   * CANCELADO como registro de auditoría de la Saga compensada.
   *
   * Manejo de fallas de red: cada llamada REST tiene timeout (ver
   * HttpModule en loans.module.ts). Si un servicio no responde, se
   * responde 503 (Service Unavailable) en lugar de un error genérico.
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
      await this.compensateFailedLoan(dto);
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(
        'No se pudo confirmar el préstamo, la operación fue revertida',
      );
    }
  }

  /**
   * Compensación de la Saga: libera el ejemplar reservado y deja un
   * registro CANCELADO para auditar los intentos de préstamo revertidos.
   * Si la propia compensación falla (p. ej. catalog-service caído) solo
   * se registra el error: el registro CANCELADO permite detectar y
   * reconciliar la inconsistencia a posteriori.
   */
  private async compensateFailedLoan(dto: CreateLoanDto): Promise<void> {
    try {
      await this.releaseBookCopy(dto.bookId);
    } catch (releaseError) {
      this.logger.error(
        `La compensación (release ${dto.bookId}) también falló, se requiere reconciliación manual: ${releaseError}`,
      );
    }
    try {
      await this.loansRepository.save(
        this.loansRepository.create({
          bookId: dto.bookId,
          memberId: dto.memberId,
          status: LoanStatus.CANCELADO,
        }),
      );
    } catch (persistError) {
      this.logger.error(
        `No se pudo persistir el registro CANCELADO de auditoría: ${persistError}`,
      );
    }
  }

  /**
   * Devolución de un préstamo:
   *  1. Valida que el préstamo exista y esté activo
   *  2. Marca el préstamo como devuelto con su returnDate
   *  3. Publica el evento "prestamo.devuelto" en Redis
   *
   * A diferencia de la creación (síncrona/orquestada), la devolución es
   * event-driven: catalog-service consume el evento para reponer el
   * ejemplar y members-service lo consume para decrementar activeLoans.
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
        this.httpService.patch(
          `${MEMBERS_URL}/members/${memberId}/mark-delinquent`,
        ),
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo marcar como moroso al socio ${memberId}: ${error}`,
      );
    }
  }

  private async checkMemberEligibility(memberId: string) {
    const data = await this.callService<{ eligible: boolean; reason?: string }>(
      'members-service',
      this.httpService.get(`${MEMBERS_URL}/members/${memberId}/eligibility`),
    );
    return data;
  }

  private reserveBookCopy(bookId: string) {
    return this.callService(
      'catalog-service',
      this.httpService.patch(`${CATALOG_URL}/books/${bookId}/reserve`),
    );
  }

  private releaseBookCopy(bookId: string) {
    return this.callService(
      'catalog-service',
      this.httpService.patch(`${CATALOG_URL}/books/${bookId}/release`),
    );
  }

  private confirmMemberLoan(memberId: string) {
    return this.callService(
      'members-service',
      this.httpService.patch(
        `${MEMBERS_URL}/members/${memberId}/increment-loans`,
      ),
    );
  }

  /**
   * Ejecuta una llamada REST a otro servicio distinguiendo dos familias
   * de error:
   *  - Falla de red / timeout (el servicio no respondió): 503 hacia el
   *    cliente, para que sepa que es un problema transitorio de
   *    infraestructura y no de su solicitud.
   *  - Error de negocio devuelto por el servicio (4xx/5xx con cuerpo):
   *    se propaga el mensaje y el status original.
   */
  private async callService<T = unknown>(
    serviceName: string,
    request$: Observable<{ data: T }>,
  ): Promise<T> {
    try {
      const { data } = await firstValueFrom(request$);
      return data;
    } catch (error) {
      if (error instanceof AxiosError) {
        if (!error.response) {
          this.logger.error(
            `${serviceName} no responde (${error.code ?? 'error de red'}): ${error.message}`,
          );
          throw new ServiceUnavailableException(
            `${serviceName} no está disponible, intente nuevamente más tarde`,
          );
        }
        const upstreamMessage =
          (error.response.data as { message?: string })?.message ??
          error.message;
        throw new HttpException(
          `${serviceName}: ${upstreamMessage}`,
          error.response.status,
        );
      }
      throw error;
    }
  }
}
