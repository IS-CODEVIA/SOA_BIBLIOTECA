import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class CreateMemberDto {
  @ApiProperty({ example: 'Ana Torres' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'ana.torres@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '********', minLength: 6 })
  @IsString()
  @MinLength(6)
  password: string;
}
