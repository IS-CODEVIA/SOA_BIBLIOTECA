import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';

const MEMBERS_URL = process.env.MEMBERS_SERVICE_URL ?? 'http://localhost:3002';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly httpService: HttpService) {}

  async login(email: string, password: string): Promise<{ access_token: string }> {
    try {
      const { data } = await firstValueFrom(
        this.httpService.post(`${MEMBERS_URL}/members/login`, { email, password }),
      );
      return data as { access_token: string };
    } catch (error) {
      this.logger.error(`Error validando credenciales contra members-service: ${error}`);
      throw new UnauthorizedException('Credenciales inválidas');
    }
  }
}
