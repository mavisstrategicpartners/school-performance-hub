-- CreateEnum
CREATE TYPE "MissedLessonCaseStatus" AS ENUM ('open', 'upheld', 'dismissed');

-- CreateTable
CREATE TABLE "MissedLessonCase" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "teacherMembershipId" TEXT NOT NULL,
    "status" "MissedLessonCaseStatus" NOT NULL DEFAULT 'open',
    "responseBody" TEXT,
    "respondedAt" TIMESTAMP(3),
    "decidedByMembershipId" TEXT,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissedLessonCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissedLessonReport" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "reporterMembershipId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MissedLessonReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MissedLessonCase_schoolId_status_idx" ON "MissedLessonCase"("schoolId", "status");

-- CreateIndex
CREATE INDEX "MissedLessonCase_schoolId_teacherMembershipId_idx" ON "MissedLessonCase"("schoolId", "teacherMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "MissedLessonCase_schoolId_slotId_date_key" ON "MissedLessonCase"("schoolId", "slotId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MissedLessonCase_schoolId_id_key" ON "MissedLessonCase"("schoolId", "id");

-- CreateIndex
CREATE INDEX "MissedLessonReport_schoolId_reporterMembershipId_date_idx" ON "MissedLessonReport"("schoolId", "reporterMembershipId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MissedLessonReport_schoolId_caseId_reporterMembershipId_key" ON "MissedLessonReport"("schoolId", "caseId", "reporterMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "MissedLessonReport_schoolId_id_key" ON "MissedLessonReport"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "MissedLessonCase" ADD CONSTRAINT "MissedLessonCase_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedLessonCase" ADD CONSTRAINT "MissedLessonCase_schoolId_slotId_fkey" FOREIGN KEY ("schoolId", "slotId") REFERENCES "TimetableSlot"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedLessonCase" ADD CONSTRAINT "MissedLessonCase_schoolId_teacherMembershipId_fkey" FOREIGN KEY ("schoolId", "teacherMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedLessonReport" ADD CONSTRAINT "MissedLessonReport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedLessonReport" ADD CONSTRAINT "MissedLessonReport_schoolId_caseId_fkey" FOREIGN KEY ("schoolId", "caseId") REFERENCES "MissedLessonCase"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissedLessonReport" ADD CONSTRAINT "MissedLessonReport_schoolId_reporterMembershipId_fkey" FOREIGN KEY ("schoolId", "reporterMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A decision always says who decided, when and why; an open case has none of these
-- (not expressible in Prisma).
ALTER TABLE "MissedLessonCase" ADD CONSTRAINT "MissedLessonCase_decision_check" CHECK (
  ("status" = 'open' AND "decidedByMembershipId" IS NULL AND "decidedAt" IS NULL AND "decisionNote" IS NULL)
  OR ("status" <> 'open' AND "decidedByMembershipId" IS NOT NULL AND "decidedAt" IS NOT NULL
      AND "decisionNote" IS NOT NULL)
);

-- The teacher's response and its time are set together.
ALTER TABLE "MissedLessonCase" ADD CONSTRAINT "MissedLessonCase_response_check" CHECK (
  ("responseBody" IS NULL) = ("respondedAt" IS NULL)
);

-- Nobody decides a case about their own lesson (role matrix v1.0).
ALTER TABLE "MissedLessonCase" ADD CONSTRAINT "MissedLessonCase_not_own_check" CHECK (
  "decidedByMembershipId" IS NULL OR "decidedByMembershipId" <> "teacherMembershipId"
);
