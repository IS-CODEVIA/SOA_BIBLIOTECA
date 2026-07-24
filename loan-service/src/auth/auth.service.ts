import {
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { User } from './entities/user.entity';

const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * Seed del usuario administrador inicial, tomado de las variables de
   * entorno AUTH_ADMIN_USER / AUTH_ADMIN_PASSWORD. Solo se crea si la
   * tabla de usuarios está vacía; en despliegues reales estas
   * credenciales deben venir de un manejador de secretos.
   */
  async onModuleInit(): Promise<void> {
    const count = await this.usersRepository.count();
    if (count > 0) return;

    const username = process.env.AUTH_ADMIN_USER ?? 'admin';
    const password = process.env.AUTH_ADMIN_PASSWORD ?? 'change-me-in-prod';
    await this.usersRepository.save(
      this.usersRepository.create({
        username,
        passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
        role: 'admin',
      }),
    );
    this.logger.log(
      `Usuario administrador inicial "${username}" creado (cambiar la contraseña por defecto)`,
    );
  }

  async login(
    username: string,
    password: string,
  ): Promise<{ access_token: string }> {
    const user = await this.usersRepository.findOne({ where: { username } });
    // bcrypt.compare siempre se ejecuta (contra un hash dummy si el
    // usuario no existe) para no filtrar por timing qué usuarios existen.
    const hash =
      user?.passwordHash ??
      '$2a$10$C6UzMDM.H6dfI/f/IKcEeO7Kx0vHhOD3ZBhZq0O0P3q1n0eS2eG3W';
    const valid = await bcrypt.compare(password, hash);
    if (!user || !valid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const payload = { sub: user.id, username: user.username, role: user.role };
    return { access_token: this.jwtService.sign(payload) };
  }
}
