import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';

// TODO: este login es un stub para pruebas. Debe validar credenciales
// reales (contra members-service o un proveedor de identidad) antes
// de emitir el token.
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly jwtService: JwtService) {}

  @Post('login')
  @ApiOperation({ summary: '[stub] Emitir un JWT de prueba para el orquestador' })
  login(@Body() body: { username: string }) {
    const payload = { sub: 'dev-user', username: body?.username ?? 'demo' };
    return { access_token: this.jwtService.sign(payload) };
  }
}
