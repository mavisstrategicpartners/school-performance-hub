-- CreateEnum
CREATE TYPE "StaffStatusKind" AS ENUM ('present', 'approved_leave', 'duty');

-- CreateEnum
CREATE TYPE "ReliefStatus" AS ENUM ('pending', 'confirmed');

-- CreateTable
CREATE TABLE "StaffStatus" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "StaffStatusKind" NOT NULL,
    "note" TEXT,
    "recordedByMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReliefAssignment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "slotId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "absentMembershipId" TEXT NOT NULL,
    "reliefMembershipId" TEXT NOT NULL,
    "status" "ReliefStatus" NOT NULL DEFAULT 'pending',
    "assignedByMembershipId" TEXT NOT NULL,
    "confirmedByMembershipId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReliefAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffStatus_schoolId_date_idx" ON "StaffStatus"("schoolId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "StaffStatus_schoolId_membershipId_date_key" ON "StaffStatus"("schoolId", "membershipId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "StaffStatus_schoolId_id_key" ON "StaffStatus"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ReliefAssignment_schoolId_date_idx" ON "ReliefAssignment"("schoolId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ReliefAssignment_schoolId_slotId_date_key" ON "ReliefAssignment"("schoolId", "slotId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ReliefAssignment_schoolId_date_periodId_reliefMembershipId_key" ON "ReliefAssignment"("schoolId", "date", "periodId", "reliefMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "ReliefAssignment_schoolId_id_key" ON "ReliefAssignment"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "StaffStatus" ADD CONSTRAINT "StaffStatus_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffStatus" ADD CONSTRAINT "StaffStatus_schoolId_membershipId_fkey" FOREIGN KEY ("schoolId", "membershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffStatus" ADD CONSTRAINT "StaffStatus_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_schoolId_slotId_fkey" FOREIGN KEY ("schoolId", "slotId") REFERENCES "TimetableSlot"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_schoolId_periodId_fkey" FOREIGN KEY ("schoolId", "periodId") REFERENCES "TimetablePeriod"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_schoolId_absentMembershipId_fkey" FOREIGN KEY ("schoolId", "absentMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_schoolId_reliefMembershipId_fkey" FOREIGN KEY ("schoolId", "reliefMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_schoolId_assignedByMembershipId_fkey" FOREIGN KEY ("schoolId", "assignedByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A confirmed assignment always says who confirmed it and when (not expressible in Prisma).
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_confirmed_check" CHECK (
  ("status" = 'pending' AND "confirmedByMembershipId" IS NULL AND "confirmedAt" IS NULL)
  OR ("status" = 'confirmed' AND "confirmedByMembershipId" IS NOT NULL AND "confirmedAt" IS NOT NULL)
);

-- The relief teacher is never the absent teacher.
ALTER TABLE "ReliefAssignment" ADD CONSTRAINT "ReliefAssignment_not_self_check" CHECK (
  "reliefMembershipId" <> "absentMembershipId"
);
