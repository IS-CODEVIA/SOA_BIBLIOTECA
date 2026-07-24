import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AxiosError } from 'axios';
import { of, throwError } from 'rxjs';
import { LoansService } from './loans.service';
import { Loan, LoanStatus } from './entities/loan.entity';
import { RedisService } from '../redis/redis.service';

const ok = () => of({ data: {} });
const eligible = () => of({ data: { eligible: true } });
const notEligible = (reason: string) =>
  of({ data: { eligible: false, reason } });
const networkError = () =>
  throwError(() => new AxiosError('timeout', 'ECONNABORTED'));

describe('LoansService', () => {
  let service: LoansService;

  const repo = {
    create: jest.fn((data: Partial<Loan>) => data as Loan),
    save: jest.fn((data: Partial<Loan>) =>
      Promise.resolve({ id: 'loan-1', ...data } as Loan),
    ),
    find: jest.fn(),
    findOne: jest.fn(),
    findAndCount: jest.fn(),
  };
  const http = { get: jest.fn(), patch: jest.fn() };
  const redis = { publish: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        LoansService,
        { provide: getRepositoryToken(Loan), useValue: repo },
        { provide: HttpService, useValue: http },
        { provide: RedisService, useValue: redis },
      ],
    }).compile();
    service = moduleRef.get(LoansService);
  });

  describe('create (Saga de préstamo)', () => {
    it('camino feliz: reserva, confirma, persiste con dueDate y publica prestamo.creado', async () => {
      http.get.mockReturnValue(eligible());
      http.patch.mockReturnValue(ok());

      const loan = await service.create({
        bookId: 'book-1',
        memberId: 'member-1',
      });

      expect(loan.status).toBe(LoanStatus.ACTIVO);
      expect(loan.dueDate).toBeInstanceOf(Date);
      expect(loan.dueDate.getTime()).toBeGreaterThan(Date.now());
      expect(http.patch).toHaveBeenCalledWith(
        expect.stringContaining('/books/book-1/reserve'),
      );
      expect(http.patch).toHaveBeenCalledWith(
        expect.stringContaining('/members/member-1/increment-loans'),
      );
      expect(redis.publish).toHaveBeenCalledWith(
        'prestamo.creado',
        expect.objectContaining({ loanId: 'loan-1' }),
      );
    });

    it('rechaza el préstamo si el socio no es elegible, sin reservar ejemplar', async () => {
      http.get.mockReturnValue(notEligible('Límite de préstamos alcanzado'));

      await expect(
        service.create({ bookId: 'book-1', memberId: 'member-1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(http.patch).not.toHaveBeenCalled();
    });

    it('compensación: si falla la confirmación libera el ejemplar y persiste CANCELADO', async () => {
      http.get.mockReturnValue(eligible());
      http.patch.mockImplementation((url: string) => {
        if (url.includes('/increment-loans')) {
          return throwError(
            () =>
              new AxiosError(
                'server error',
                'ERR_BAD_RESPONSE',
                undefined,
                {},
                {
                  status: 500,
                  data: { message: 'boom' },
                } as never,
              ),
          );
        }
        return ok();
      });

      await expect(
        service.create({ bookId: 'book-1', memberId: 'member-1' }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(http.patch).toHaveBeenCalledWith(
        expect.stringContaining('/books/book-1/release'),
      );
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: LoanStatus.CANCELADO }),
      );
      expect(redis.publish).not.toHaveBeenCalled();
    });

    it('falla de red al confirmar: responde 503 y ejecuta la compensación', async () => {
      http.get.mockReturnValue(eligible());
      http.patch.mockImplementation((url: string) =>
        url.includes('/increment-loans') ? networkError() : ok(),
      );

      await expect(
        service.create({ bookId: 'book-1', memberId: 'member-1' }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(http.patch).toHaveBeenCalledWith(
        expect.stringContaining('/books/book-1/release'),
      );
    });

    it('falla de red en members-service al inicio: responde 503 sin tocar el catálogo', async () => {
      http.get.mockReturnValue(networkError());

      await expect(
        service.create({ bookId: 'book-1', memberId: 'member-1' }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(http.patch).not.toHaveBeenCalled();
    });
  });

  describe('returnLoan', () => {
    const activeLoan = (overrides: Partial<Loan> = {}): Loan => ({
      id: 'loan-1',
      bookId: 'book-1',
      memberId: 'member-1',
      loanDate: new Date(),
      dueDate: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      returnDate: null as unknown as Date,
      status: LoanStatus.ACTIVO,
      ...overrides,
    });

    it('marca devuelto, registra returnDate y publica prestamo.devuelto', async () => {
      repo.findOne.mockResolvedValue(activeLoan());

      const loan = await service.returnLoan('loan-1');

      expect(loan.status).toBe(LoanStatus.DEVUELTO);
      expect(loan.returnDate).toBeInstanceOf(Date);
      expect(redis.publish).toHaveBeenCalledWith(
        'prestamo.devuelto',
        expect.objectContaining({ loanId: 'loan-1', bookId: 'book-1' }),
      );
      // La liberación del ejemplar es event-driven: no hay REST aquí.
      expect(http.patch).not.toHaveBeenCalled();
    });

    it('rechaza devolver un préstamo que no está activo', async () => {
      repo.findOne.mockResolvedValue(
        activeLoan({ status: LoanStatus.DEVUELTO }),
      );
      await expect(service.returnLoan('loan-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('devolución fuera de plazo marca al socio como moroso', async () => {
      repo.findOne.mockResolvedValue(
        activeLoan({ dueDate: new Date(Date.now() - 24 * 3600 * 1000) }),
      );
      http.patch.mockReturnValue(ok());

      await service.returnLoan('loan-1');

      expect(http.patch).toHaveBeenCalledWith(
        expect.stringContaining('/members/member-1/mark-delinquent'),
      );
    });
  });

  describe('checkOverdueLoans', () => {
    it('marca morosos y publica prestamo.vencido solo para préstamos vencidos', async () => {
      const overdue = {
        id: 'loan-1',
        bookId: 'book-1',
        memberId: 'member-1',
        status: LoanStatus.ACTIVO,
        dueDate: new Date(Date.now() - 24 * 3600 * 1000),
      };
      const current = {
        id: 'loan-2',
        bookId: 'book-2',
        memberId: 'member-2',
        status: LoanStatus.ACTIVO,
        dueDate: new Date(Date.now() + 24 * 3600 * 1000),
      };
      repo.find.mockResolvedValue([overdue, current]);
      http.patch.mockReturnValue(ok());

      const result = await service.checkOverdueLoans();

      expect(result.overdue).toBe(1);
      expect(http.patch).toHaveBeenCalledTimes(1);
      expect(http.patch).toHaveBeenCalledWith(
        expect.stringContaining('/members/member-1/mark-delinquent'),
      );
      expect(redis.publish).toHaveBeenCalledWith(
        'prestamo.vencido',
        expect.objectContaining({ loanId: 'loan-1' }),
      );
    });
  });
});
