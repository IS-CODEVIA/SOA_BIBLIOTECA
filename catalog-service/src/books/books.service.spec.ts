import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BooksService } from './books.service';
import { Book } from './entities/book.entity';

describe('BooksService', () => {
  let service: BooksService;

  const repo = {
    create: jest.fn((data: Partial<Book>) => data as Book),
    save: jest.fn((data: Partial<Book>) =>
      Promise.resolve({ id: 'book-1', ...data } as Book),
    ),
    findOne: jest.fn(),
    findAndCount: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        BooksService,
        { provide: getRepositoryToken(Book), useValue: repo },
      ],
    }).compile();
    service = moduleRef.get(BooksService);
  });

  it('create inicializa availableCopies igual a totalCopies', async () => {
    const book = await service.create({
      title: 'Cien años de soledad',
      author: 'Gabriel García Márquez',
      isbn: '978-0307474728',
      totalCopies: 3,
    });
    expect(book.availableCopies).toBe(3);
  });

  it('findOne lanza NotFoundException si el libro no existe', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('findAll pagina con skip/take y devuelve metadatos', async () => {
    repo.findAndCount.mockResolvedValue([[{ id: 'book-1' }], 11]);
    const result = await service.findAll({ page: 2, limit: 5 });
    expect(repo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 5 }),
    );
    expect(result).toEqual({
      data: [{ id: 'book-1' }],
      total: 11,
      page: 2,
      limit: 5,
    });
  });

  it('reserveCopy descuenta un ejemplar disponible', async () => {
    repo.findOne.mockResolvedValue({
      id: 'book-1',
      totalCopies: 3,
      availableCopies: 2,
    });
    const book = await service.reserveCopy('book-1');
    expect(book.availableCopies).toBe(1);
  });

  it('reserveCopy falla si no hay ejemplares disponibles', async () => {
    repo.findOne.mockResolvedValue({
      id: 'book-1',
      totalCopies: 3,
      availableCopies: 0,
    });
    await expect(service.reserveCopy('book-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('releaseCopy repone sin superar totalCopies', async () => {
    repo.findOne.mockResolvedValue({
      id: 'book-1',
      totalCopies: 3,
      availableCopies: 3,
    });
    const book = await service.releaseCopy('book-1');
    expect(book.availableCopies).toBe(3);
  });
});
