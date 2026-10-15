-- CreateEnum
CREATE TYPE "IntegrationStatus" AS ENUM ('proposed', 'approved', 'unavailable', 'pending');

-- CreateTable
CREATE TABLE "Integration" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'proposed',
    "approvalReference" TEXT,
    "ownerContact" TEXT,
    "notes" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Integration_archivedAt_name_idx" ON "Integration"("archivedAt", "name");


-- Do not drop. Invariant (G-25): one active (not archived) register row per name. An archived
-- row's name can be reused; unarchiving is refused while an active row has the same name.
CREATE UNIQUE INDEX "integration_name_active_unique"
  ON "Integration"("name") WHERE "archivedAt" IS NULL;
