import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Usuarios operadores de la biblioteca (bibliotecarios/administradores)
// que pueden autenticarse contra loan-service para gestionar préstamos.
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  username: string;

  // Hash bcrypt, nunca la contraseña en texto plano.
  @Column()
  passwordHash: string;

  @Column({ default: 'bibliotecario' })
  role: string;

  @CreateDateColumn()
  createdAt: Date;
}
