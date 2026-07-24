import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MembersService } from './members.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@ApiTags('members')
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar un socio' })
  create(@Body() dto: CreateMemberDto) {
    return this.membersService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar socios (paginado)' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.membersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un socio por id' })
  findOne(@Param('id') id: string) {
    return this.membersService.findOne(id);
  }

  @Get(':id/eligibility')
  @ApiOperation({
    summary:
      'Consultado por loan-service (REST síncrono) antes de confirmar un préstamo',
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

  @Patch(':id/mark-delinquent')
  @ApiOperation({
    summary:
      'Marca al socio como moroso (invocado por loan-service ante préstamos vencidos)',
  })
  markDelinquent(@Param('id') id: string) {
    return this.membersService.markDelinquent(id);
  }

  @Patch(':id/reactivate')
  @ApiOperation({
    summary: 'Regulariza a un socio moroso (vuelve a estado activo)',
  })
  reactivate(@Param('id') id: string) {
    return this.membersService.reactivate(id);
  }
}
