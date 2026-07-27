# Pendientes del proyecto (avance actual: ~30%)

Este documento lista lo que falta para cumplir completamente con la actividad ACT5-C2.
Cada bloque está pensado como una **unidad de trabajo independiente**: idealmente una
rama (`feature/...`) y un Pull Request por persona/bloque, para que cada integrante
tenga commits propios como evidencia de participación.

## Ya hecho (para no repetir trabajo)

- [x] 3 servicios NestJS (`catalog-service`, `members-service`, `loan-service`) creados con Nest CLI.
- [x] Entidades TypeORM: `Book`, `Member`, `Loan`.
- [x] DTOs con `class-validator` + Swagger (`@nestjs/swagger`) en los 3 servicios.
- [x] Endpoints CRUD básicos de `books` y `members`.
- [x] Endpoints de soporte a la Saga: `availability`, `reserve`, `release` (catalog) y `eligibility`, `increment-loans`, `decrement-loans` (members).
- [x] `LoansService.create()` en loan-service: orquesta REST contra los otros dos servicios y compensa (release) si falla la confirmación.
- [x] Stub de Redis pub/sub (`RedisService.publish`) — publica `prestamo.creado`.
- [x] Stub de autenticación JWT (`AuthModule`, `JwtAuthGuard`) protegiendo `/loans`.
- [x] `docker-compose.yml` raíz con los 3 servicios + Redis + 3 Postgres.
- [x] `docs/arquitectura.md` con diagrama Mermaid (sync REST vs async Redis) y explicación de la Saga.
- [x] `docs/osimm.md` con la plantilla de evaluación (tabla vacía).
- [x] Contratos OpenAPI borrador en `docs/openapi/*.yaml`.

## Pendiente — Backend / lógica de negocio

- [x] **Endpoint de devolución** (`POST /loans/:id/return` en loan-service): marcar `Loan.status = devuelto`, `returnDate`, llamar a `catalog-service` para liberar el ejemplar, y publicar evento `prestamo.devuelto`.
- [x] **Escenario de falla adicional**: simular/gestionar el caso en que `members-service` o `catalog-service` no responden (timeout) durante la orquestación — agregar manejo explícito de errores de red, no solo errores de negocio.
- [x] **Cálculo de fecha de vencimiento** (`dueDate`) al crear el préstamo (p. ej. +14 días) y lógica de mora que actualice `Member.status = moroso` cuando corresponda.
- [x] **Consumidor real de Redis**: implementar en `catalog-service` y/o `members-service` un listener (`ioredis` `subscribe`) para el canal `prestamo.creado` (y `prestamo.devuelto`), de modo que el evento asíncrono realmente sea consumido por otro servicio (hoy solo se publica).
- [x] Revisar si el estado `LoanStatus.CANCELADO` se debe usar en la compensación (hoy la compensación simplemente no persiste el préstamo) — definir el comportamiento correcto y documentarlo.
  - **Decisión**: la compensación ahora persiste el préstamo con `status = CANCELADO` (en vez de no persistirlo) para mantener un registro de auditoría de las operaciones fallidas.
  - Ver `loan-service/src/loans/loans.service.ts` bloque `catch` en `create()`.
- [x] Validaciones adicionales: `ISBN` con formato válido, límites de negocio configurables por entorno, paginación en los listados (`GET /books`, `GET /members`, `GET /loans`).

## Pendiente — Seguridad

- [ ] Reemplazar el login stub de `loan-service` (`POST /auth/login`) por una validación real de usuario/contraseña (o integrarlo contra `members-service`/tabla de usuarios de biblioteca).
- [ ] Decidir y documentar si `catalog-service` y `members-service` también deben exigir JWT en sus endpoints (hoy se asume red interna confiable — dejar esto explícito en `docs/arquitectura.md`).
- [ ] Mover `JWT_SECRET` y credenciales de BD a un manejo de secretos real (no texto plano en `.env`/`docker-compose.yml`) antes de cualquier despliegue público.

## Pendiente — Calidad / testing

- [ ] Tests unitarios de `BooksService`, `MembersService`, `LoansService` (casos felices + casos de error).
- [ ] Test e2e que fuerce el camino de compensación de la Saga (p. ej. mockear falla de `members-service` en el paso de confirmación y verificar que el ejemplar se libera en `catalog-service`).
- [ ] Linter/formatter corriendo en CI (GitHub Actions) para los 3 servicios.

## Pendiente — Infraestructura / despliegue

- [ ] Ejecutar y verificar `docker compose up --build` de punta a punta (no se probó en este avance).
- [ ] Agregar `healthcheck` a los servicios de Postgres y Redis en `docker-compose.yml` para que `depends_on` espere a que estén realmente listos.
- [ ] Desplegar los 3 servicios + Redis + BD en un entorno accesible (Render, Railway, Fly.io, VM propia, etc.) y documentar las URLs en el README.
- [ ] Definir variables de entorno de producción (no reusar `dev-secret-change-me`).

## Pendiente — Documentación / entregables del curso

- [ ] Completar la tabla de `docs/osimm.md` (nivel por dimensión, evidencia, nivel general, brechas y plan de acción).
- [ ] Exportar los contratos OpenAPI reales desde Swagger (`GET /docs-json` de cada servicio) y reemplazar los borradores en `docs/openapi/`.
- [ ] Armar el PDF + versión editable con: diseño de arquitectura, diagrama, evaluación OSIMM, enlaces a repos y enlaces al sistema desplegado.
- [ ] Publicar el repositorio en GitHub, agregar a todos los integrantes como colaboradores, y comentar el dominio elegido ("Biblioteca / Préstamos") en la actividad del curso.
- [ ] Configurar la rama `main` como protegida (o al menos acordar en equipo) para que todo el trabajo entre por Pull Request, no por push directo.

## Cómo tomar una tarea

1. Elegí un ítem de esta lista (o coordinen en equipo quién toma cuál).
2. Creá una rama: `git checkout -b feature/<nombre-corto-de-la-tarea>`.
3. Hacé commits pequeños y descriptivos a medida que avanzás.
4. Abrí un Pull Request hacia `main` cuando esté listo, y pedile revisión a un compañero.
5. Tachá el ítem correspondiente en este archivo como parte del PR.
