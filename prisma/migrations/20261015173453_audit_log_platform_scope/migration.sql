-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "scope" TEXT NOT NULL DEFAULT 'school',
ALTER COLUMN "schoolId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "AuditLog_scope_createdAt_idx" ON "AuditLog"("scope", "createdAt");


-- Do not drop. Invariant (G-27): scope is 'school' or 'platform'; school rows always carry a school.
-- Existing rows are all scope 'school' with a schoolId, so they satisfy this.
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_scope_check"
  CHECK ("scope" IN ('school', 'platform') AND ("scope" = 'platform' OR "schoolId" IS NOT NULL));
