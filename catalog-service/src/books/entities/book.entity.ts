import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('books')
export class Book {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column()
  author: string;

  @Column({ unique: true })
  isbn: string;

  @Column({ default: 1 })
  totalCopies: number;

  // TODO: mover a una tabla "copies" independiente si se necesita
  // rastrear el estado de cada ejemplar físico individualmente.
  @Column({ default: 1 })
  availableCopies: number;
}
