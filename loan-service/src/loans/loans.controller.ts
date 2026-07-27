import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { LoansService } from './loans.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import { PaginationQueryDto } from './dto/pagination.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('loans')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('loans')
export class LoansController {
  constructor(private readonly loansService: LoansService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear un préstamo (orquesta catalog-service y members-service vía REST)',
  })
  create(@Body() dto: CreateLoanDto) {
    return this.loansService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar préstamos (paginado)' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.loansService.findAll(query);
  }

  @Post(':id/return')
  @ApiOperation({ summary: 'Devolver un libro y liberar el ejemplar' })
  @ApiParam({ name: 'id', description: 'UUID del préstamo' })
  return(@Param('id') id: string) {
    return this.loansService.returnLoan(id);
  }
}
