import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { MembersService } from './members.service';
import { Member, MemberStatus } from './entities/member.entity';

describe('MembersService', () => {
  let service: MembersService;

  const repo = {
    create: jest.fn((data: Partial<Member>) => data as Member),
    save: jest.fn((data: Partial<Member>) =>
      Promise.resolve({ id: 'member-1', ...data } as Member),
    ),
    findOne: jest.fn(),
    findAndCount: jest.fn(),
  };

  const baseMember = (overrides: Partial<Member> = {}): Member => ({
    id: 'member-1',
    name: 'Ana Torres',
    email: 'ana@example.com',
    status: MemberStatus.ACTIVO,
    activeLoans: 0,
    maxLoans: 3,
    ...overrides,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: getRepositoryToken(Member), useValue: repo },
      ],
    }).compile();
    service = moduleRef.get(MembersService);
  });

  it('create aplica el máximo de préstamos por defecto si no se especifica', async () => {
    const member = await service.create({
      name: 'Ana Torres',
      email: 'ana@example.com',
    });
    expect(member.maxLoans).toBe(3);
  });

  it('create respeta un maxLoans explícito', async () => {
    const member = await service.create({
      name: 'Ana Torres',
      email: 'ana@example.com',
      maxLoans: 5,
    });
    expect(member.maxLoans).toBe(5);
  });

  it('findOne lanza NotFoundException si el socio no existe', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  describe('checkEligibility', () => {
    it('socio activo con cupo es elegible', async () => {
      repo.findOne.mockResolvedValue(baseMember());
      const result = await service.checkEligibility('member-1');
      expect(result.eligible).toBe(true);
    });

    it('socio moroso no es elegible', async () => {
      repo.findOne.mockResolvedValue(
        baseMember({ status: MemberStatus.MOROSO }),
      );
      const result = await service.checkEligibility('member-1');
      expect(result.eligible).toBe(false);
      expect(result.reason).toContain('moroso');
    });

    it('socio en el límite de préstamos no es elegible', async () => {
      repo.findOne.mockResolvedValue(baseMember({ activeLoans: 3 }));
      const result = await service.checkEligibility('member-1');
      expect(result.eligible).toBe(false);
      expect(result.reason).toContain('Límite');
    });
  });

  it('incrementActiveLoans suma un préstamo activo', async () => {
    repo.findOne.mockResolvedValue(baseMember({ activeLoans: 1 }));
    const member = await service.incrementActiveLoans('member-1');
    expect(member.activeLoans).toBe(2);
  });

  it('decrementActiveLoans no baja de cero', async () => {
    repo.findOne.mockResolvedValue(baseMember({ activeLoans: 0 }));
    const member = await service.decrementActiveLoans('member-1');
    expect(member.activeLoans).toBe(0);
  });

  it('markDelinquent marca moroso a un socio activo', async () => {
    repo.findOne.mockResolvedValue(baseMember());
    const member = await service.markDelinquent('member-1');
    expect(member.status).toBe(MemberStatus.MOROSO);
  });

  it('markDelinquent no toca a un socio suspendido', async () => {
    repo.findOne.mockResolvedValue(
      baseMember({ status: MemberStatus.SUSPENDIDO }),
    );
    const member = await service.markDelinquent('member-1');
    expect(member.status).toBe(MemberStatus.SUSPENDIDO);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('reactivate regulariza a un socio moroso', async () => {
    repo.findOne.mockResolvedValue(baseMember({ status: MemberStatus.MOROSO }));
    const member = await service.reactivate('member-1');
    expect(member.status).toBe(MemberStatus.ACTIVO);
  });
});
