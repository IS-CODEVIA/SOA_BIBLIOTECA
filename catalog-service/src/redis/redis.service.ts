import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit {
  private readonly logger = new Logger(RedisService.name);
  private readonly subscriber: Redis;

  constructor() {
    this.subscriber = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
  }

  onModuleInit() {
    this.subscriber.subscribe('prestamo.devuelto', (err) => {
      if (err) {
        this.logger.error(`Error al suscribirse a prestamo.devuelto: ${err}`);
        return;
      }
      this.logger.log('Suscrito a prestamo.devuelto');
    });

    this.subscriber.on('message', (channel, message) => {
      this.logger.log(`Recibido evento "${channel}": ${message}`);

      if (channel === 'prestamo.devuelto') {
        try {
          const payload = JSON.parse(message) as {
            loanId: string;
            bookId: string;
            memberId: string;
            returnDate: string;
            wasOverdue: boolean;
          };
          this.logger.log(
            `Libro ${payload.bookId} devuelto (loan ${payload.loanId}). ` +
              `El catalog-service podría usar este evento para actualizar stats.`,
          );
        } catch (e) {
          this.logger.error(`Error parseando mensaje: ${e}`);
        }
      }
    });
  }
}
