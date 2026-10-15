-- CreateTable
CREATE TABLE "SupportAccessSession" (
    "id" TEXT NOT NULL,
    "systemAdminId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,

    CONSTRAINT "SupportAccessSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportAccessSession_systemAdminId_startedAt_idx" ON "SupportAccessSession"("systemAdminId", "startedAt");

-- CreateIndex
CREATE INDEX "SupportAccessSession_schoolId_startedAt_idx" ON "SupportAccessSession"("schoolId", "startedAt");

-- AddForeignKey
ALTER TABLE "SupportAccessSession" ADD CONSTRAINT "SupportAccessSession_systemAdminId_fkey" FOREIGN KEY ("systemAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAccessSession" ADD CONSTRAINT "SupportAccessSession_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Do not drop. Invariant (G-21): one open support session per system admin at a time.
CREATE UNIQUE INDEX "SupportAccessSession_one_open_per_admin"
  ON "SupportAccessSession"("systemAdminId") WHERE "endedAt" IS NULL;

-- Do not drop. Invariant (G-21): support access is time-boxed to at most 120 minutes, and only
-- ends as "manual" or "expired".
ALTER TABLE "SupportAccessSession" ADD CONSTRAINT "SupportAccessSession_timebox_check"
  CHECK ("expiresAt" > "startedAt" AND "expiresAt" <= "startedAt" + interval '120 minutes');
ALTER TABLE "SupportAccessSession" ADD CONSTRAINT "SupportAccessSession_endReason_check"
  CHECK ("endReason" IS NULL OR "endReason" IN ('manual', 'expired'));
