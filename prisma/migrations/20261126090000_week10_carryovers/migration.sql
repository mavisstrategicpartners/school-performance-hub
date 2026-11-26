-- CreateEnum
CREATE TYPE "AppointmentAttendance" AS ENUM ('attended', 'no_show');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "attendance" "AppointmentAttendance",
ADD COLUMN     "outcomeNote" TEXT,
ADD COLUMN     "outcomeRecordedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ReliefAssignment" ADD COLUMN     "notifiedStatus" "ReliefStatus";

-- CreateTable
CREATE TABLE "NotificationDigest" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDigest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDigest_schoolId_kind_date_key" ON "NotificationDigest"("schoolId", "kind", "date");

-- AddForeignKey
ALTER TABLE "NotificationDigest" ADD CONSTRAINT "NotificationDigest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Hand-written (not expressible in Prisma).

-- A meeting outcome only on a confirmed appointment, always with its time; a note needs an outcome.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_outcome_check" CHECK (
  ("attendance" IS NULL AND "outcomeRecordedAt" IS NULL AND "outcomeNote" IS NULL)
  OR ("attendance" IS NOT NULL AND "outcomeRecordedAt" IS NOT NULL AND "status" = 'confirmed')
);
