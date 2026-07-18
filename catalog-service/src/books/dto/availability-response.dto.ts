import { ApiProperty } from '@nestjs/swagger';

// DTO consumido por loan-service (comunicación síncrona REST)
// para validar disponibilidad antes de confirmar un préstamo.
export class AvailabilityResponseDto {
  @ApiProperty()
  bookId: string;

  @ApiProperty()
  available: boolean;

  @ApiProperty()
  availableCopies: number;
}
