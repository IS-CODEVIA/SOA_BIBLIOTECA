import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { MemberStatus } from '../entities/member.entity';

export class UpdateStatusDto {
  @ApiProperty({ enum: MemberStatus, example: MemberStatus.MOROSO })
  @IsEnum(MemberStatus)
  @IsNotEmpty()
  status: MemberStatus;
}
