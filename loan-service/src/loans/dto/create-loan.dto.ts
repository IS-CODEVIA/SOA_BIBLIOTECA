import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

export class CreateLoanDto {
  @ApiProperty({ description: 'id del libro en catalog-service' })
  @IsUUID()
  @IsNotEmpty()
  bookId: string;

  @ApiProperty({ description: 'id del socio en members-service' })
  @IsUUID()
  @IsNotEmpty()
  memberId: string;
}
