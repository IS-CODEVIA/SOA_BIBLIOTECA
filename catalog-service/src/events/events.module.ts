import { Module } from '@nestjs/common';
import { BooksModule } from '../books/books.module';
import { RedisSubscriberService } from './redis-subscriber.service';

@Module({
  imports: [BooksModule],
  providers: [RedisSubscriberService],
})
export class EventsModule {}
