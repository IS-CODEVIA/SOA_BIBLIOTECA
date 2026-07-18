# Arquitectura — Biblioteca / Préstamos

> Estado: **borrador / avance ~30%**. Ver [PENDIENTES.md](../PENDIENTES.md) para lo que falta.

## 1. Identificación de servicios

| Servicio | Responsabilidad exclusiva | Tipo |
|---|---|---|
| **catalog-service** | Catálogo de libros y disponibilidad de ejemplares | Servicio real (contrato REST, BD propia `catalog_db`) |
| **members-service** | Socios de la biblioteca: alta, estado (activo/moroso/suspendido), elegibilidad para préstamo | Servicio real (contrato REST, BD propia `members_db`) |
| **loan-service** | Orquestación del préstamo/devolución: valida contra los otros dos, aplica la Saga y publica eventos | Servicio real, actúa como **orquestador** (contrato REST, BD propia `loan_db`) |

Funciones que **NO** son servicios independientes (viven como lógica interna dentro de un servicio):
- Cálculo de fecha de vencimiento y multas → interno a `loan-service`.
- Validación de formato de ISBN/email → interno a cada servicio (DTOs con `class-validator`).
- Reglas de "máximo de préstamos por socio" → interno a `members-service` (no amerita servicio propio).

## 2. Comunicación

- **Síncrona (REST/HTTP)**: `loan-service` llama a `catalog-service` (`GET /books/:id/availability`, `PATCH /books/:id/reserve|release`) y a `members-service` (`GET /members/:id/eligibility`, `PATCH /members/:id/increment-loans|decrement-loans`) para validar y confirmar antes de crear el préstamo.
- **Asíncrona (Redis pub/sub)**: `loan-service` publica el evento `prestamo.creado` tras confirmar el préstamo. Otro(s) servicio(s) se suscriben para actualizar su propio estado sin acoplarse por REST. *(Consumidor pendiente de implementar — ver PENDIENTES.md)*.

## 3. Diagrama

```mermaid
flowchart LR
    subgraph Cliente
        C[App / Postman]
    end

    subgraph loan-service [loan-service :3003 - orquestador]
        LC[LoansController + JwtAuthGuard]
        LS[LoansService - Saga]
        LDB[(loan_db)]
    end

    subgraph catalog-service [catalog-service :3001]
        BC[BooksController]
        BS[BooksService]
        BDB[(catalog_db)]
    end

    subgraph members-service [members-service :3002]
        MC[MembersController]
        MS[MembersService]
        MDB[(members_db)]
    end

    R[(Redis pub/sub)]

    C -- "POST /loans (JWT)" --> LC --> LS --> LDB

    LS -- "REST síncrono: eligibility / increment-loans" --> MC
    MC --> MS --> MDB

    LS -- "REST síncrono: availability / reserve / release" --> BC
    BC --> BS --> BDB

    LS -- "publica prestamo.creado" --> R
    R -. "consume (TODO)" .-> BS
    R -. "consume (TODO)" .-> MS
```

## 4. Saga: creación de un préstamo

**Tipo de flujo: orquestación** (el orquestador es `loan-service`, que conoce y dirige los pasos; no hay coreografía basada solo en eventos para el camino feliz).

1. `loan-service` → `members-service`: `GET /members/:id/eligibility`. Si no es elegible, se rechaza sin tocar el catálogo.
2. `loan-service` → `catalog-service`: `PATCH /books/:id/reserve`. Si no hay ejemplares, se rechaza.
3. `loan-service` → `members-service`: `PATCH /members/:id/increment-loans`.
4. `loan-service` persiste el préstamo en `loan_db`.
5. `loan-service` publica `prestamo.creado` en Redis.

**Compensación (falla en el paso 3 o 4)**: `loan-service` invoca `PATCH /books/:id/release` en `catalog-service` para devolver el ejemplar reservado, y responde con error al cliente. El préstamo no queda persistido (o se marca `cancelado`, según se defina — ver PENDIENTES.md).

## 5. Seguridad

- `loan-service` protege sus endpoints (`/loans`) con `JwtAuthGuard` (Bearer token).
- Endpoint `/auth/login` es un **stub** que emite un JWT de prueba — falta integrar validación real de credenciales (ver PENDIENTES.md).
- Pendiente: uniformar la protección JWT en `catalog-service` y `members-service` si se decide que sus endpoints internos también deben validarse (hoy se asume red interna confiable, a revisar).
