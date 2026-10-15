-- CreateEnum
CREATE TYPE "Weekday" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY');

-- CreateTable
CREATE TABLE "TimetablePeriod" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "isTeaching" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimetablePeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimetableSlot" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "teacherMembershipId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "day" "Weekday" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimetableSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearnerProfile" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "admissionNumber" TEXT NOT NULL,
    "membershipId" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearnerProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuardianLink" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "parentMembershipId" TEXT NOT NULL,
    "relationship" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuardianLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TimetablePeriod_schoolId_sortOrder_key" ON "TimetablePeriod"("schoolId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "TimetablePeriod_schoolId_name_key" ON "TimetablePeriod"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TimetablePeriod_schoolId_id_key" ON "TimetablePeriod"("schoolId", "id");

-- CreateIndex
CREATE INDEX "TimetableSlot_schoolId_termId_teacherMembershipId_idx" ON "TimetableSlot"("schoolId", "termId", "teacherMembershipId");

-- CreateIndex
CREATE INDEX "TimetableSlot_schoolId_termId_classId_idx" ON "TimetableSlot"("schoolId", "termId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableSlot_schoolId_termId_day_periodId_classId_key" ON "TimetableSlot"("schoolId", "termId", "day", "periodId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableSlot_schoolId_termId_day_periodId_teacherMembershi_key" ON "TimetableSlot"("schoolId", "termId", "day", "periodId", "teacherMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "TimetableSlot_schoolId_id_key" ON "TimetableSlot"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LearnerProfile_membershipId_key" ON "LearnerProfile"("membershipId");

-- CreateIndex
CREATE INDEX "LearnerProfile_schoolId_classId_idx" ON "LearnerProfile"("schoolId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "LearnerProfile_schoolId_admissionNumber_key" ON "LearnerProfile"("schoolId", "admissionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LearnerProfile_schoolId_id_key" ON "LearnerProfile"("schoolId", "id");

-- CreateIndex
CREATE INDEX "GuardianLink_schoolId_parentMembershipId_idx" ON "GuardianLink"("schoolId", "parentMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "GuardianLink_schoolId_learnerId_parentMembershipId_key" ON "GuardianLink"("schoolId", "learnerId", "parentMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "GuardianLink_schoolId_id_key" ON "GuardianLink"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "TimetablePeriod" ADD CONSTRAINT "TimetablePeriod_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "Class"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_schoolId_subjectId_fkey" FOREIGN KEY ("schoolId", "subjectId") REFERENCES "Subject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_schoolId_teacherMembershipId_fkey" FOREIGN KEY ("schoolId", "teacherMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_schoolId_periodId_fkey" FOREIGN KEY ("schoolId", "periodId") REFERENCES "TimetablePeriod"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerProfile" ADD CONSTRAINT "LearnerProfile_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerProfile" ADD CONSTRAINT "LearnerProfile_schoolId_classId_fkey" FOREIGN KEY ("schoolId", "classId") REFERENCES "Class"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerProfile" ADD CONSTRAINT "LearnerProfile_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_schoolId_parentMembershipId_fkey" FOREIGN KEY ("schoolId", "parentMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
