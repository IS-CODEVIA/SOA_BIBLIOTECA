import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateMemberDto {
  @ApiProperty({ example: 'Ana Torres' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'ana.torres@example.com' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({
    example: 3,
    minimum: 1,
    maximum: 10,
    description:
      'Máximo de préstamos simultáneos. Si se omite, se usa DEFAULT_MAX_LOANS (configurable por entorno).',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxLoans?: number;
}
