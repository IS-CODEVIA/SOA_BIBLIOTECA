import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpModule } from '@nestjs/axios';
import { Loan } from './entities/loan.entity';
import { LoansService } from './loans.service';
import { LoansController } from './loans.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Loan]),
    // Timeout explícito para detectar servicios caídos durante la
    // orquestación de la Saga (configurable por entorno).
    HttpModule.register({
      timeout: Number(process.env.HTTP_TIMEOUT_MS ?? 5000),
      maxRedirects: 0,
    }),
    AuthModule,
  ],
  controllers: [LoansController],
  providers: [LoansService],
})
export class LoansModule {}
