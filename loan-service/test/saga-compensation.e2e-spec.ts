import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { HttpService } from '@nestjs/axios';
import { AxiosError } from 'axios';
import { of, throwError } from 'rxjs';
import request from 'supertest';
import { LoansController } from '../src/loans/loans.controller';
import { LoansService } from '../src/loans/loans.service';
import { Loan, LoanStatus } from '../src/loans/entities/loan.entity';
import { RedisService } from '../src/redis/redis.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';

/**
 * E2E del camino de compensación de la Saga "crear préstamo":
 * se simula que members-service falla en el paso de confirmación
 * (increment-loans) y se verifica que loan-service:
 *  - libera el ejemplar reservado en catalog-service (release)
 *  - persiste el intento como CANCELADO (auditoría)
 *  - responde 400 al cliente sin publicar prestamo.creado
 */
describe('Saga de préstamo — compensación (e2e)', () => {
  let app: INestApplication;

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

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [LoansController],
      providers: [
        LoansService,
        { provide: getRepositoryToken(Loan), useValue: repo },
        { provide: HttpService, useValue: http },
        { provide: RedisService, useValue: redis },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('si members-service falla al confirmar, libera el ejemplar y persiste CANCELADO', async () => {
    http.get.mockReturnValue(of({ data: { eligible: true } }));
    http.patch.mockImplementation((url: string) => {
      if (url.includes('/increment-loans')) {
        return throwError(
          () =>
            new AxiosError('server error', 'ERR_BAD_RESPONSE', undefined, {}, {
              status: 500,
              data: { message: 'members-service explotó' },
            } as never),
        );
      }
      return of({ data: {} });
    });

    await request(app.getHttpServer())
      .post('/loans')
      .send({
        bookId: '3f8e2a34-1c9b-4f6d-9d2e-8a5b6c7d8e9f',
        memberId: 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d',
      })
      .expect(400);

    // Compensación: se liberó el ejemplar reservado.
    expect(http.patch).toHaveBeenCalledWith(
      expect.stringContaining('/reserve'),
    );
    expect(http.patch).toHaveBeenCalledWith(
      expect.stringContaining('/release'),
    );
    // Auditoría: el intento quedó registrado como CANCELADO.
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: LoanStatus.CANCELADO }),
    );
    // Nunca se anunció un préstamo que no existió.
    expect(redis.publish).not.toHaveBeenCalled();
  });

  it('si members-service no responde (timeout), devuelve 503', async () => {
    http.get.mockReturnValue(
      throwError(() => new AxiosError('timeout', 'ECONNABORTED')),
    );

    await request(app.getHttpServer())
      .post('/loans')
      .send({
        bookId: '3f8e2a34-1c9b-4f6d-9d2e-8a5b6c7d8e9f',
        memberId: 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d',
      })
      .expect(503);

    expect(http.patch).not.toHaveBeenCalled();
  });
});
