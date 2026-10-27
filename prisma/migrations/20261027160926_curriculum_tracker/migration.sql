-- CreateEnum
CREATE TYPE "LessonStatus" AS ENUM ('done', 'not_done');

-- CreateEnum
CREATE TYPE "LessonReason" AS ENUM ('absent', 'school_event', 'exam', 'load_shedding', 'resource_shortage', 'other');

-- CreateTable
CREATE TABLE "CurriculumTopic" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CurriculumTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonRecord" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "LessonStatus" NOT NULL,
    "topicId" TEXT,
    "reason" "LessonReason",
    "reasonNote" TEXT,
    "recoveryDate" DATE,
    "recordedByMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CurriculumTopic_schoolId_subjectId_gradeId_termId_week_idx" ON "CurriculumTopic"("schoolId", "subjectId", "gradeId", "termId", "week");

-- CreateIndex
CREATE UNIQUE INDEX "CurriculumTopic_schoolId_id_key" ON "CurriculumTopic"("schoolId", "id");

-- CreateIndex
CREATE INDEX "LessonRecord_schoolId_date_idx" ON "LessonRecord"("schoolId", "date");

-- CreateIndex
CREATE INDEX "LessonRecord_schoolId_topicId_idx" ON "LessonRecord"("schoolId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonRecord_schoolId_slotId_date_key" ON "LessonRecord"("schoolId", "slotId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "LessonRecord_schoolId_id_key" ON "LessonRecord"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "CurriculumTopic" ADD CONSTRAINT "CurriculumTopic_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumTopic" ADD CONSTRAINT "CurriculumTopic_schoolId_subjectId_fkey" FOREIGN KEY ("schoolId", "subjectId") REFERENCES "Subject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumTopic" ADD CONSTRAINT "CurriculumTopic_schoolId_gradeId_fkey" FOREIGN KEY ("schoolId", "gradeId") REFERENCES "Grade"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumTopic" ADD CONSTRAINT "CurriculumTopic_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRecord" ADD CONSTRAINT "LessonRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRecord" ADD CONSTRAINT "LessonRecord_schoolId_slotId_fkey" FOREIGN KEY ("schoolId", "slotId") REFERENCES "TimetableSlot"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRecord" ADD CONSTRAINT "LessonRecord_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "CurriculumTopic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRecord" ADD CONSTRAINT "LessonRecord_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Shape of a record (not expressible in Prisma):
--   done     → no reason, no recovery date
--   not_done → reason and recovery date both set, recovery after the lesson date
ALTER TABLE "LessonRecord" ADD CONSTRAINT "LessonRecord_status_shape_check" CHECK (
  ("status" = 'done' AND "reason" IS NULL AND "recoveryDate" IS NULL)
  OR ("status" = 'not_done' AND "reason" IS NOT NULL AND "recoveryDate" IS NOT NULL
      AND "recoveryDate" > "date" AND "topicId" IS NULL)
);

ALTER TABLE "CurriculumTopic" ADD CONSTRAINT "CurriculumTopic_week_check" CHECK ("week" BETWEEN 1 AND 20);
