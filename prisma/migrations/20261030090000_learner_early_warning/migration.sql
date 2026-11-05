-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('present', 'absent', 'late');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('open', 'closed');

-- CreateEnum
CREATE TYPE "ReferralEntryKind" AS ENUM ('action', 'evidence', 'parent_contact');

-- CreateTable
CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "recordedByMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissedWork" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "classSubjectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "recordedByMembershipId" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissedWork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "ownerMembershipId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'open',
    "outcome" TEXT,
    "closedByMembershipId" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdByMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralEntry" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "referralId" TEXT NOT NULL,
    "kind" "ReferralEntryKind" NOT NULL,
    "body" TEXT NOT NULL,
    "authorMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttendanceRecord_schoolId_date_idx" ON "AttendanceRecord"("schoolId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_schoolId_learnerId_date_key" ON "AttendanceRecord"("schoolId", "learnerId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_schoolId_id_key" ON "AttendanceRecord"("schoolId", "id");

-- CreateIndex
CREATE INDEX "MissedWork_schoolId_learnerId_dueDate_idx" ON "MissedWork"("schoolId", "learnerId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "MissedWork_schoolId_id_key" ON "MissedWork"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Referral_schoolId_status_dueDate_idx" ON "Referral"("schoolId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "Referral_schoolId_learnerId_idx" ON "Referral"("schoolId", "learnerId");

-- CreateIndex
CREATE INDEX "Referral_schoolId_ownerMembershipId_idx" ON "Referral"("schoolId", "ownerMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_schoolId_id_key" ON "Referral"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ReferralEntry_schoolId_referralId_idx" ON "ReferralEntry"("schoolId", "referralId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralEntry_schoolId_id_key" ON "ReferralEntry"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedWork" ADD CONSTRAINT "MissedWork_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedWork" ADD CONSTRAINT "MissedWork_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedWork" ADD CONSTRAINT "MissedWork_schoolId_classSubjectId_fkey" FOREIGN KEY ("schoolId", "classSubjectId") REFERENCES "ClassSubject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedWork" ADD CONSTRAINT "MissedWork_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_schoolId_ownerMembershipId_fkey" FOREIGN KEY ("schoolId", "ownerMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_schoolId_createdByMembershipId_fkey" FOREIGN KEY ("schoolId", "createdByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralEntry" ADD CONSTRAINT "ReferralEntry_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralEntry" ADD CONSTRAINT "ReferralEntry_schoolId_referralId_fkey" FOREIGN KEY ("schoolId", "referralId") REFERENCES "Referral"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralEntry" ADD CONSTRAINT "ReferralEntry_schoolId_authorMembershipId_fkey" FOREIGN KEY ("schoolId", "authorMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A closed referral always has its outcome, who closed it and when; an open one has none
-- (not expressible in Prisma).
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_closed_check" CHECK (
  ("status" = 'open' AND "outcome" IS NULL AND "closedByMembershipId" IS NULL AND "closedAt" IS NULL)
  OR ("status" = 'closed' AND "outcome" IS NOT NULL AND "closedByMembershipId" IS NOT NULL
      AND "closedAt" IS NOT NULL)
);
