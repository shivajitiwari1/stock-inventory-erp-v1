-- Migration 0023: tenant marker and derived master tables.
-- PostgreSQL-compatible, idempotent conversion of the legacy MySQL DDL so the
-- additive runner can genuinely execute and record it on existing schemas.
-- New tenants receive the same structures from database/postgres/tenant.sql.

CREATE TABLE IF NOT EXISTS "tenant_marker" (
  "tenant" extensions.citext NOT NULL,
  "namespace" extensions.citext,
  "schemaVersion" integer,
  CONSTRAINT "pk_tenant_marker" PRIMARY KEY ("tenant"),
  CONSTRAINT "uq_tenant_marker_namespace" UNIQUE ("namespace")
);

CREATE TABLE IF NOT EXISTS "bins" (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext,
  "code" extensions.citext,
  "name" extensions.citext,
  "status" extensions.citext,
  "warehouseId" extensions.citext,
  "locationId" extensions.citext,
  "rack" extensions.citext,
  "shelf" extensions.citext,
  "level" extensions.citext,
  "binType" extensions.citext DEFAULT 'GENERAL',
  "capacity" numeric(18,4),
  "capacityUnit" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc'),
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc'),
  CONSTRAINT "pk_bins" PRIMARY KEY ("id"),
  CONSTRAINT "uq_bins_companyId" UNIQUE ("companyId", "code")
);
CREATE INDEX IF NOT EXISTS "idx_bins_warehouse" ON "bins" ("warehouseId");
CREATE INDEX IF NOT EXISTS "idx_bins_location" ON "bins" ("locationId");

CREATE TABLE IF NOT EXISTS "cost_centres" (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext,
  "code" extensions.citext,
  "name" extensions.citext,
  "status" extensions.citext,
  "projectId" extensions.citext,
  "departmentId" extensions.citext,
  "parentId" extensions.citext,
  "budgetReference" extensions.citext,
  "budgetAmount" numeric(18,2),
  CONSTRAINT "pk_cost_centres" PRIMARY KEY ("id"),
  CONSTRAINT "uq_cost_centres_companyId" UNIQUE ("companyId", "code")
);
CREATE INDEX IF NOT EXISTS "idx_cost_centres_project" ON "cost_centres" ("projectId");
CREATE INDEX IF NOT EXISTS "idx_cost_centres_department" ON "cost_centres" ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_cost_centres_parent" ON "cost_centres" ("parentId");

CREATE TABLE IF NOT EXISTS "financial_years" (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext,
  "code" extensions.citext,
  "name" extensions.citext,
  "status" extensions.citext,
  CONSTRAINT "pk_financial_years" PRIMARY KEY ("id"),
  CONSTRAINT "uq_financial_years_companyId" UNIQUE ("companyId", "code")
);
