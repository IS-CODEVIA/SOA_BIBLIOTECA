import { Module } from '@nestjs/common';
import { MembersModule } from '../members/members.module';
import { RedisSubscriberService } from './redis-subscriber.service';

@Module({
  imports: [MembersModule],
  providers: [RedisSubscriberService],
})
export class EventsModule {}
