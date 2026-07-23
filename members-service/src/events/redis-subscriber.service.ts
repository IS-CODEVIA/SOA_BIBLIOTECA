import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import { MembersService } from '../members/members.service';

// Canales del bus de eventos publicados por loan-service.
const CHANNELS = ['prestamo.creado', 'prestamo.devuelto'];

interface LoanEvent {
  loanId: string;
  bookId: string;
  memberId: string;
}

/**
 * Consumidor asíncrono (Redis pub/sub) de los eventos de préstamo:
 *  - "prestamo.devuelto": decrementa activeLoans del socio. Este ajuste
 *    en la devolución es 100% event-driven, no hay llamada REST.
 *  - "prestamo.creado": solo se registra con fines de auditoría; el
 *    incremento de activeLoans ya ocurrió de forma síncrona (REST)
 *    durante la Saga, volver a incrementar duplicaría el efecto.
 */
@Injectable()
export class RedisSubscriberService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisSubscriberService.name);
  private readonly subscriber: Redis;

  constructor(private readonly membersService: MembersService) {
    this.subscriber = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
  }

  onModuleInit() {
    this.subscriber.on('message', (channel, message) => {
      void this.handleMessage(channel, message);
    });
    this.subscriber
      .subscribe(...CHANNELS)
      .then(() =>
        this.logger.log(`Suscripto a los canales: ${CHANNELS.join(', ')}`),
      )
      .catch((error) =>
        this.logger.error(`No se pudo suscribir a Redis: ${error}`),
      );
  }

  private async handleMessage(channel: string, message: string): Promise<void> {
    let event: LoanEvent;
    try {
      event = JSON.parse(message) as LoanEvent;
    } catch {
      this.logger.warn(`Mensaje inválido en "${channel}": ${message}`);
      return;
    }

    this.logger.log(`Evento recibido en "${channel}": ${message}`);

    if (channel === 'prestamo.devuelto') {
      try {
        await this.membersService.decrementActiveLoans(event.memberId);
        this.logger.log(
          `activeLoans decrementado para el socio ${event.memberId} (préstamo ${event.loanId})`,
        );
      } catch (error) {
        this.logger.error(
          `No se pudo decrementar activeLoans del socio ${event.memberId}: ${error}`,
        );
      }
    }
  }

  onModuleDestroy() {
    this.subscriber.disconnect();
  }
}
