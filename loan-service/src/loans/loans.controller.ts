import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LoansService } from './loans.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@ApiTags('loans')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('loans')
export class LoansController {
  constructor(private readonly loansService: LoansService) {}

  @Post()
  @ApiOperation({
    summary:
      'Crear un préstamo (orquesta catalog-service y members-service vía REST)',
  })
  create(@Body() dto: CreateLoanDto) {
    return this.loansService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar préstamos (paginado)' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.loansService.findAll(query);
  }

  @Post('check-overdue')
  @ApiOperation({
    summary:
      'Revisión de mora: marca morosos a los socios con préstamos vencidos y publica "prestamo.vencido"',
  })
  checkOverdue() {
    return this.loansService.checkOverdueLoans();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un préstamo por id' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.loansService.findOne(id);
  }

  @Post(':id/return')
  @ApiOperation({
    summary:
      'Devolver un préstamo: libera el ejemplar en catalog-service y publica "prestamo.devuelto"',
  })
  returnLoan(@Param('id', ParseUUIDPipe) id: string) {
    return this.loansService.returnLoan(id);
  }
}
