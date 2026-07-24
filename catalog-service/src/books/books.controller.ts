import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BooksService } from './books.service';
import { CreateBookDto } from './dto/create-book.dto';
import { AvailabilityResponseDto } from './dto/availability-response.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@ApiTags('books')
@Controller('books')
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar un libro en el catálogo' })
  create(@Body() dto: CreateBookDto) {
    return this.booksService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar libros del catálogo (paginado)' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.booksService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un libro por id' })
  findOne(@Param('id') id: string) {
    return this.booksService.findOne(id);
  }

  @Get(':id/availability')
  @ApiOperation({
    summary:
      'Consultado por loan-service (REST síncrono) antes de confirmar un préstamo',
  })
  async availability(
    @Param('id') id: string,
  ): Promise<AvailabilityResponseDto> {
    const book = await this.booksService.findOne(id);
    return {
      bookId: book.id,
      available: book.availableCopies > 0,
      availableCopies: book.availableCopies,
    };
  }

  @Patch(':id/reserve')
  @ApiOperation({
    summary: 'Reserva un ejemplar (paso de la Saga de préstamo)',
  })
  reserve(@Param('id') id: string) {
    return this.booksService.reserveCopy(id);
  }

  @Patch(':id/release')
  @ApiOperation({ summary: 'Libera un ejemplar (compensación de la Saga)' })
  release(@Param('id') id: string) {
    return this.booksService.releaseCopy(id);
  }
}
