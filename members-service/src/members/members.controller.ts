import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MembersService } from './members.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { PaginationQueryDto } from './dto/pagination.dto';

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

  @Patch(':id/status')
  @ApiOperation({ summary: 'Actualizar estado del socio (ej. marcar moroso)' })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.membersService.updateStatus(id, dto.status);
  }
}
