import { ApiProperty } from '@nestjs/swagger';
import { IsISBN, IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class CreateBookDto {
  @ApiProperty({ example: 'Cien años de soledad' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Gabriel García Márquez' })
  @IsString()
  @IsNotEmpty()
  author: string;

  @ApiProperty({
    example: '978-0307474728',
    description: 'ISBN-10 o ISBN-13 válido',
  })
  @IsISBN()
  isbn: string;

  @ApiProperty({ example: 3, minimum: 1 })
  @IsInt()
  @Min(1)
  totalCopies: number;
}
