import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Member, MemberStatus } from './entities/member.entity';
import { CreateMemberDto } from './dto/create-member.dto';
import { EligibilityResponseDto } from './dto/eligibility-response.dto';
import {
  PaginatedResult,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto';

// Límite de préstamos simultáneos por defecto, configurable por entorno.
const DEFAULT_MAX_LOANS = Number(process.env.DEFAULT_MAX_LOANS ?? 3);

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(Member)
    private readonly membersRepository: Repository<Member>,
  ) {}

  create(dto: CreateMemberDto): Promise<Member> {
    const member = this.membersRepository.create({
      ...dto,
      maxLoans: dto.maxLoans ?? DEFAULT_MAX_LOANS,
    });
    return this.membersRepository.save(member);
  }

  async findAll({
    page,
    limit,
  }: PaginationQueryDto): Promise<PaginatedResult<Member>> {
    const [data, total] = await this.membersRepository.findAndCount({
      skip: (page - 1) * limit,
      take: limit,
      order: { name: 'ASC' },
    });
    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<Member> {
    const member = await this.membersRepository.findOne({ where: { id } });
    if (!member) throw new NotFoundException(`Socio ${id} no encontrado`);
    return member;
  }

  // Llamado vía REST por loan-service antes de confirmar un préstamo.
  async checkEligibility(id: string): Promise<EligibilityResponseDto> {
    const member = await this.findOne(id);
    if (member.status !== MemberStatus.ACTIVO) {
      return {
        memberId: id,
        eligible: false,
        reason: `Socio en estado ${member.status}`,
      };
    }
    if (member.activeLoans >= member.maxLoans) {
      return {
        memberId: id,
        eligible: false,
        reason: 'Límite de préstamos alcanzado',
      };
    }
    return { memberId: id, eligible: true };
  }

  // Paso de la Saga: confirma el préstamo incrementando el contador.
  async incrementActiveLoans(id: string): Promise<Member> {
    const member = await this.findOne(id);
    member.activeLoans += 1;
    return this.membersRepository.save(member);
  }

  // Compensación de la Saga ante fallo posterior en el flujo de préstamo.
  async decrementActiveLoans(id: string): Promise<Member> {
    const member = await this.findOne(id);
    member.activeLoans = Math.max(0, member.activeLoans - 1);
    return this.membersRepository.save(member);
  }

  // Invocado por loan-service cuando detecta un préstamo vencido:
  // el socio queda "moroso" y deja de ser elegible para nuevos préstamos.
  async markDelinquent(id: string): Promise<Member> {
    const member = await this.findOne(id);
    if (member.status === MemberStatus.SUSPENDIDO) return member;
    member.status = MemberStatus.MOROSO;
    return this.membersRepository.save(member);
  }

  // Regulariza a un socio moroso (p. ej. tras devolver y pagar la multa).
  async reactivate(id: string): Promise<Member> {
    const member = await this.findOne(id);
    if (member.status === MemberStatus.MOROSO) {
      member.status = MemberStatus.ACTIVO;
      return this.membersRepository.save(member);
    }
    return member;
  }
}
