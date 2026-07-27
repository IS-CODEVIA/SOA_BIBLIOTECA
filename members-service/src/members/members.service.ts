import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Member, MemberStatus } from './entities/member.entity';
import { CreateMemberDto } from './dto/create-member.dto';
import { EligibilityResponseDto } from './dto/eligibility-response.dto';
import { paginatedResponse, PaginationQueryDto } from './dto/pagination.dto';

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(Member)
    private readonly membersRepository: Repository<Member>,
  ) {}

  create(dto: CreateMemberDto): Promise<Member> {
    const defaultMaxLoans = Number(process.env.DEFAULT_MAX_LOANS ?? 3);
    const member = this.membersRepository.create({
      ...dto,
      maxLoans: defaultMaxLoans,
    });
    return this.membersRepository.save(member);
  }

  async findAll(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const [data, total] = await this.membersRepository.findAndCount({
      skip: (page - 1) * limit,
      take: limit,
      order: { name: 'ASC' },
    });
    return paginatedResponse(data, total, page, limit);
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

  async decrementActiveLoans(id: string): Promise<Member> {
    const member = await this.findOne(id);
    member.activeLoans = Math.max(0, member.activeLoans - 1);
    return this.membersRepository.save(member);
  }

  async updateStatus(id: string, status: MemberStatus): Promise<Member> {
    const member = await this.findOne(id);
    member.status = status;
    return this.membersRepository.save(member);
  }
}
