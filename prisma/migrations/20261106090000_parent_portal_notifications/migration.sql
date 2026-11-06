
-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "cancelledByMembershipId" TEXT,
ADD COLUMN     "notifiedStatus" "AppointmentStatus";

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "notifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Notice" ADD COLUMN     "emailedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Message_schoolId_notifiedAt_deliverAt_idx" ON "Message"("schoolId", "notifiedAt", "deliverAt");

