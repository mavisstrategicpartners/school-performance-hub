-- A monotonic sequence on audit rows (week 10 hardening). Postgres now() is the transaction's
-- start time, so rows written in one transaction share createdAt and can't be ordered by it.
-- Existing rows are numbered in their best-known order (createdAt, then id); new rows take the
-- next value from the sequence as they are inserted.

CREATE SEQUENCE "AuditLog_seq_seq" AS BIGINT;

ALTER TABLE "AuditLog" ADD COLUMN "seq" BIGINT;

UPDATE "AuditLog" AS a
SET "seq" = n.rn
FROM (SELECT "id", row_number() OVER (ORDER BY "createdAt", "id") AS rn FROM "AuditLog") AS n
WHERE a."id" = n."id";

SELECT setval('"AuditLog_seq_seq"', COALESCE((SELECT max("seq") FROM "AuditLog"), 0) + 1, false);

ALTER TABLE "AuditLog"
  ALTER COLUMN "seq" SET DEFAULT nextval('"AuditLog_seq_seq"'),
  ALTER COLUMN "seq" SET NOT NULL;

ALTER SEQUENCE "AuditLog_seq_seq" OWNED BY "AuditLog"."seq";

-- CreateIndex
CREATE UNIQUE INDEX "AuditLog_seq_key" ON "AuditLog"("seq");
