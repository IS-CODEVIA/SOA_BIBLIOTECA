import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

// Bus de eventos asíncrono (Redis pub/sub). loan-service publica el
// evento principal del escenario ("prestamo.creado"); catalog-service
// y/o members-service deben suscribirse a este canal.
// TODO: implementar los consumidores en catalog-service / members-service.
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly publisher: Redis;

  constructor() {
    this.publisher = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
  }

  async publish(
    channel: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    this.logger.log(
      `Publicando evento en "${channel}": ${JSON.stringify(payload)}`,
    );
    await this.publisher.publish(channel, JSON.stringify(payload));
  }

  onModuleDestroy() {
    this.publisher.disconnect();
  }
}
