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

  @ApiProperty({ nullable: true })
  dueDate?: Date;

  @ApiProperty({ nullable: true })
  returnDate?: Date;

  @ApiProperty({ enum: LoanStatus })
  status: LoanStatus;
}
