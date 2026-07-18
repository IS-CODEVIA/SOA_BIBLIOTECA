import { ApiProperty } from '@nestjs/swagger';

// DTO consumido por loan-service (comunicación síncrona REST)
// para validar si el socio puede tomar un nuevo préstamo.
export class EligibilityResponseDto {
  @ApiProperty()
  memberId: string;

  @ApiProperty()
  eligible: boolean;

  @ApiProperty({ required: false })
  reason?: string;
}
