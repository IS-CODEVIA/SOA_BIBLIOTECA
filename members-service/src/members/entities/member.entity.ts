import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export enum MemberStatus {
  ACTIVO = 'activo',
  MOROSO = 'moroso',
  SUSPENDIDO = 'suspendido',
}

@Entity('members')
export class Member {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  email: string;

  @Column({ type: 'varchar', default: MemberStatus.ACTIVO })
  status: MemberStatus;

  @Column({ default: 0 })
  activeLoans: number;

  // Máximo de préstamos simultáneos permitidos para este socio.
  @Column({ default: 3 })
  maxLoans: number;
}
