import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MembersService } from './members.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { LoginDto } from '../auth/dto/login.dto';

@ApiTags('members')
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar un socio' })
  create(@Body() dto: CreateMemberDto) {
    return this.membersService.create(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validar credenciales y obtener JWT' })
  login(@Body() dto: LoginDto) {
    return this.membersService.login(dto.email, dto.password);
  }

  @Get()
  @ApiOperation({ summary: 'Listar socios' })
  findAll() {
    return this.membersService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un socio por id' })
  findOne(@Param('id') id: string) {
    return this.membersService.findOne(id);
  }

  @Get(':id/eligibility')
  @ApiOperation({
    summary: 'Consultado por loan-service (REST síncrono) antes de confirmar un préstamo',
  })
  checkEligibility(@Param('id') id: string) {
    return this.membersService.checkEligibility(id);
  }

  @Patch(':id/increment-loans')
  @ApiOperation({ summary: 'Confirma el préstamo (paso de la Saga)' })
  increment(@Param('id') id: string) {
    return this.membersService.incrementActiveLoans(id);
  }

  @Patch(':id/decrement-loans')
  @ApiOperation({ summary: 'Compensación de la Saga' })
  decrement(@Param('id') id: string) {
    return this.membersService.decrementActiveLoans(id);
  }
}
