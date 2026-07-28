# Biblioteca / Préstamos — Arquitectura Orientada a Servicios (ACT5-C2)

Proyecto para la actividad **ACT5-C2. Diseño e Implementación de una Arquitectura Orientada a Servicios**.
Dominio de negocio: **Biblioteca / Préstamos**.

> **Estado del repositorio: ~40% (esqueleto funcional + autenticación real).**
> Este avance fue generado como punto de partida para que el equipo distribuya el trabajo restante
> con commits propios. La lista completa de pendientes está en [PENDIENTES.md](PENDIENTES.md).

## Servicios

| Servicio | Puerto | Responsabilidad |
|---|---|---|
| [`catalog-service`](catalog-service) | 3001 | Catálogo de libros y disponibilidad de ejemplares |
| [`members-service`](members-service) | 3002 | Socios de la biblioteca y su elegibilidad para préstamos |
| [`loan-service`](loan-service) | 3003 | Orquestador: crea préstamos, valida contra los otros dos servicios (REST), aplica la Saga de compensación y publica eventos en Redis. Protegido con JWT. |

Cada servicio tiene su propia base de datos PostgreSQL (sin acceso cruzado directo) y expone Swagger en `/docs`.

## Documentación

- [Diseño de arquitectura y diagrama (sync/async)](docs/arquitectura.md)
- [Evaluación OSIMM (plantilla a completar)](docs/osimm.md)
- [Contratos OpenAPI (borrador) por servicio](docs/openapi)

## Cómo correr el proyecto

### Con Docker Compose (recomendado)

```bash
cp .env.example .env
docker compose up --build
```

> `JWT_SECRET` es obligatorio — el archivo `.env` (no versionado) se carga automáticamente. Usá `.env.example` como plantilla.

Esto levanta los 3 servicios, Redis y las 3 bases de datos Postgres. Swagger disponible en:
- http://localhost:3001/docs (catalog-service)
- http://localhost:3002/docs (members-service)
- http://localhost:3003/docs (loan-service)

### En local, servicio por servicio

En cada carpeta de servicio (`catalog-service`, `members-service`, `loan-service`):

```bash
cp .env.example .env
npm install
npm run start:dev
```

Requiere tener Postgres y Redis corriendo localmente (o usar `docker compose up redis catalog-db members-db loan-db` para solo la infraestructura).

## Flujo de trabajo en GitHub

- Un repositorio por equipo, todos los integrantes como colaboradores.
- **No** hacer push directo a `main`: trabajar en ramas por feature (`feature/nombre-tarea`) y abrir Pull Request hacia `main`.
- Commits distribuidos durante la semana (evitar un solo commit gigante al final).
- Cada pendiente en [PENDIENTES.md](PENDIENTES.md) está pensado como una unidad de trabajo independiente para una rama/PR.

## Entregables pendientes (ver PENDIENTES.md para el detalle técnico)

- [ ] PDF con diseño de arquitectura + diagrama
- [ ] Documento de evaluación OSIMM completo
- [ ] Enlaces a los repositorios de GitHub del equipo
- [ ] Enlaces al sistema desplegado
