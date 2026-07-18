import { ApiProperty } from '@nestjs/swagger';
import { LoanStatus } from '../entities/loan.entity';

export class LoanResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  bookId: string;

  @ApiProperty()
  memberId: string;

  @ApiProperty()
  loanDate: Date;

  @ApiProperty({ enum: LoanStatus })
  status: LoanStatus;
}
