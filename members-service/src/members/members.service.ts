import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Member, MemberStatus } from './entities/member.entity';
import { CreateMemberDto } from './dto/create-member.dto';
import { EligibilityResponseDto } from './dto/eligibility-response.dto';

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(Member)
    private readonly membersRepository: Repository<Member>,
  ) {}

  create(dto: CreateMemberDto): Promise<Member> {
    const member = this.membersRepository.create(dto);
    return this.membersRepository.save(member);
  }

  findAll(): Promise<Member[]> {
    return this.membersRepository.find();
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
      return { memberId: id, eligible: false, reason: `Socio en estado ${member.status}` };
    }
    if (member.activeLoans >= member.maxLoans) {
      return { memberId: id, eligible: false, reason: 'Límite de préstamos alcanzado' };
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

  // TODO: exponer lógica para marcar como "moroso" cuando loan-service
  // detecte una devolución vencida (vía evento Redis "prestamo.vencido").
}
