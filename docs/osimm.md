# Evaluación OSIMM — Biblioteca / Préstamos

> Plantilla a completar por el equipo. Estado actual: **borrador, sin llenar** (ver PENDIENTES.md).

OSIMM (Open Group Service Integration Maturity Model) define 7 niveles de madurez (0 a 7). El objetivo del ejercicio es sustentar **Nivel 4 (Servicios)** sólido y evidencia de **Nivel 5 (Servicios Compuestos vía Saga)**.

## 1. Tabla por dimensión

Completar cada celda con el nivel alcanzado (0–7) y evidencia concreta (archivo/endpoint/commit).

| Dimensión | Nivel alcanzado | Evidencia | Observaciones |
|---|---|---|---|
| Modelo de negocio |  |  |  |
| Arquitectura de la organización |  |  |  |
| Estrategia empresarial y del programa |  |  |  |
| Arquitectura de la información |  |  |  |
| Métodos de construcción de aplicaciones/servicios | Nivel 4 (parcial) | 3 servicios NestJS con contratos REST propios y BD independiente | Falta contrato OpenAPI exportado formalmente |
| Infraestructura y gestión | Nivel 3–4 (parcial) | `docker-compose.yml` levanta los 3 servicios + Redis + 3 BD | Falta probar el `docker compose up` de punta a punta |
| Metodología de gobierno de información |  |  |  |

## 2. Nivel general calculado

*(Pendiente: definir la fórmula de agregación usada en clase — p. ej. promedio o el mínimo entre dimensiones — y calcular el nivel final una vez completada la tabla anterior.)*

## 3. Brechas identificadas

- [ ] No hay contratos OpenAPI exportados como archivos `.yaml` versionados (solo Swagger en runtime).
- [ ] No hay consumidor real de eventos Redis (`prestamo.creado` se publica pero nadie lo consume todavía).
- [ ] JWT solo protege `loan-service`; falta decidir y documentar el criterio de seguridad para los otros dos.
- [ ] Sin pruebas automatizadas (unitarias/e2e) que validen la Saga y su compensación.
- [ ] Sin despliegue real (solo definido para correr localmente con Docker Compose).

## 4. Plan de acción

| Brecha | Acción | Responsable | Fecha objetivo |
|---|---|---|---|
| Contratos OpenAPI versionados | Exportar `swagger.json`/`.yaml` de cada servicio a `docs/openapi/` |  |  |
| Consumidor de eventos Redis | Implementar suscriptor en catalog-service y/o members-service |  |  |
| Seguridad uniforme | Decidir y aplicar JWT (o mTLS interno) en los 3 servicios |  |  |
| Pruebas de la Saga | Agregar tests e2e que fuercen el camino de compensación |  |  |
| Despliegue | Desplegar los 3 servicios + Redis + BD en un entorno accesible públicamente |  |  |
