import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Book } from './entities/book.entity';
import { CreateBookDto } from './dto/create-book.dto';
import {
  PaginatedResult,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto';

@Injectable()
export class BooksService {
  constructor(
    @InjectRepository(Book)
    private readonly booksRepository: Repository<Book>,
  ) {}

  create(dto: CreateBookDto): Promise<Book> {
    const book = this.booksRepository.create({
      ...dto,
      availableCopies: dto.totalCopies,
    });
    return this.booksRepository.save(book);
  }

  async findAll({
    page,
    limit,
  }: PaginationQueryDto): Promise<PaginatedResult<Book>> {
    const [data, total] = await this.booksRepository.findAndCount({
      skip: (page - 1) * limit,
      take: limit,
      order: { title: 'ASC' },
    });
    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<Book> {
    const book = await this.booksRepository.findOne({ where: { id } });
    if (!book) throw new NotFoundException(`Libro ${id} no encontrado`);
    return book;
  }

  // Llamado vía REST por loan-service durante la orquestación del préstamo.
  async reserveCopy(id: string): Promise<Book> {
    const book = await this.findOne(id);
    if (book.availableCopies < 1) {
      throw new BadRequestException('No hay ejemplares disponibles');
    }
    book.availableCopies -= 1;
    return this.booksRepository.save(book);
  }

  // Repone un ejemplar. Se invoca desde dos caminos:
  //  - REST (compensación de la Saga si falla la creación del préstamo)
  //  - Redis (consumo del evento "prestamo.devuelto" al devolver un libro)
  async releaseCopy(id: string): Promise<Book> {
    const book = await this.findOne(id);
    book.availableCopies = Math.min(book.availableCopies + 1, book.totalCopies);
    return this.booksRepository.save(book);
  }
}
