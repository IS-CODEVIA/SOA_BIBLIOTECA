import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum LoanStatus {
  ACTIVO = 'activo',
  DEVUELTO = 'devuelto',
  CANCELADO = 'cancelado', // Saga compensada por fallo en algún paso
}

@Entity('loans')
export class Loan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  bookId: string;

  @Column()
  memberId: string;

  @CreateDateColumn()
  loanDate: Date;

  @Column({ nullable: true })
  dueDate: Date;

  @Column({ nullable: true })
  returnDate: Date;

  @Column({ type: 'varchar', default: LoanStatus.ACTIVO })
  status: LoanStatus;
}
