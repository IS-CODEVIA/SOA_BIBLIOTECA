import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { Member, MemberStatus } from './entities/member.entity';
import { CreateMemberDto } from './dto/create-member.dto';
import { EligibilityResponseDto } from './dto/eligibility-response.dto';

const SALT_ROUNDS = 10;

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(Member)
    private readonly membersRepository: Repository<Member>,
    private readonly jwtService: JwtService,
  ) {}

  async create(dto: CreateMemberDto): Promise<Member> {
    const hashedPassword = await bcrypt.hash(dto.password, SALT_ROUNDS);
    const member = this.membersRepository.create({
      ...dto,
      password: hashedPassword,
    });
    return this.membersRepository.save(member);
  }

  async login(email: string, password: string): Promise<{ access_token: string }> {
    const member = await this.membersRepository
      .createQueryBuilder('member')
      .addSelect('member.password')
      .where('member.email = :email', { email })
      .getOne();

    if (!member) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordValid = await bcrypt.compare(password, member.password);
    if (!passwordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const payload = { sub: member.id, email: member.email, name: member.name };
    return { access_token: this.jwtService.sign(payload) };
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
