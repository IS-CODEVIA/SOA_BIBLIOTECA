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
        AC[AuthController]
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

    C -- "POST /auth/login (email+password)" --> AC
    AC -- "POST /members/login" --> MC
    MC --> MS --> MDB
    MS -- "JWT" --> AC -- "JWT" --> C

    C -- "POST /loans (Bearer JWT)" --> LC --> LS --> LDB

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
- `POST /auth/login` en `loan-service` delega la validación de credenciales a `POST /members/login` en `members-service`.
- `members-service` almacena contraseñas hasheadas con `bcrypt` y emite JWTs firmados con `JWT_SECRET`.
- `catalog-service` y `members-service` **no exigen JWT** en sus endpoints internos. Se asume que la comunicación entre servicios ocurre en una red interna confiable (Docker network) y no está expuesta públicamente. Si en el futuro estos servicios se exponen directamente (API gateway, despliegue público), se deberá agregar `JwtAuthGuard` a sus controladores. Por ahora, solo `loan-service` valida tokens porque es el punto de entrada del cliente externo.
- `JWT_SECRET` y credenciales de BD se configuran mediante variables de entorno (`${VAR:?error}` en producción, `${VAR:-default}` en desarrollo). En `docker-compose.yml` se usan referencias a variables de entorno con fallbacks para desarrollo local. En producción deben inyectarse desde un secret manager (Docker secrets, `.env` no versionado, AWS Secrets Manager, Vault, etc.) y nunca almacenarse en texto plano en el repositorio. Ver `.env.example` en cada servicio para las variables requeridas.
