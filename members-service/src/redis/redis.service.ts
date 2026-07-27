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
    this.subscriber.subscribe('prestamo.creado', 'prestamo.devuelto', (err) => {
      if (err) {
        this.logger.error(`Error al suscribirse a canales Redis: ${err}`);
        return;
      }
      this.logger.log('Suscrito a prestamo.creado y prestamo.devuelto');
    });

    this.subscriber.on('message', (channel, message) => {
      this.logger.log(`Recibido evento "${channel}": ${message}`);

      try {
        if (channel === 'prestamo.creado') {
          const payload = JSON.parse(message) as {
            loanId: string;
            bookId: string;
            memberId: string;
            dueDate: string;
          };
          this.logger.log(
            `Préstamo creado para socio ${payload.memberId}, ` +
              `libro ${payload.bookId}, vence ${payload.dueDate}`,
          );
        }

        if (channel === 'prestamo.devuelto') {
          const payload = JSON.parse(message) as {
            loanId: string;
            bookId: string;
            memberId: string;
            returnDate: string;
            wasOverdue: boolean;
          };
          this.logger.log(
            `Devolución de socio ${payload.memberId}, libro ${payload.bookId}` +
              `${payload.wasOverdue ? ' (DEVOLUCIÓN TARDÍA)' : ''}`,
          );
        }
      } catch (e) {
        this.logger.error(`Error parseando mensaje en canal ${channel}: ${e}`);
      }
    });
  }
}
