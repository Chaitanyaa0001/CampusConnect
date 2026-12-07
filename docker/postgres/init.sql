-- Runs ONCE, the first time the Postgres container starts with an empty data volume
-- (mounted into /docker-entrypoint-initdb.d by docker-compose.override.yml).
-- One database per service; the tables are created by each service's `prisma migrate deploy`.
--
-- If the volume already exists this file is skipped. That is fine: `prisma migrate deploy`
-- creates a missing database itself. To start completely fresh: docker compose down -v

CREATE DATABASE authdb;
CREATE DATABASE userdb;
CREATE DATABASE carpooldb;
CREATE DATABASE lostfounddb;
CREATE DATABASE chatdb;
CREATE DATABASE collabdb;
