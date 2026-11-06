
-- CreateEnum
CREATE TYPE "NoticeAudience" AS ENUM ('school', 'staff', 'parents', 'learners');

-- CreateEnum
CREATE TYPE "ConsentDecision" AS ENUM ('granted', 'denied', 'withdrawn');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('requested', 'confirmed', 'declined', 'cancelled');

-- CreateEnum
CREATE TYPE "AppointmentReason" AS ENUM ('academic', 'attendance', 'behaviour', 'wellbeing', 'other');

-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('open', 'closed');

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "officeHoursEnd" TEXT NOT NULL DEFAULT '16:00',
ADD COLUMN     "officeHoursStart" TEXT NOT NULL DEFAULT '08:00';

-- CreateTable
CREATE TABLE "Notice" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" "NoticeAudience" NOT NULL,
    "gradeId" TEXT,
    "requiresAck" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "createdByMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeAcknowledgement" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoticeAcknowledgement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentRequest" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "gradeId" TEXT,
    "dueDate" DATE,
    "publishedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdByMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "parentMembershipId" TEXT NOT NULL,
    "decision" "ConsentDecision" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsultationSlot" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffMembershipId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "location" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsultationSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "parentMembershipId" TEXT NOT NULL,
    "reason" "AppointmentReason" NOT NULL,
    "note" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'requested',
    "rescheduledFromId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learnerId" TEXT NOT NULL,
    "parentMembershipId" TEXT NOT NULL,
    "staffMembershipId" TEXT NOT NULL,
    "status" "ConversationStatus" NOT NULL DEFAULT 'open',
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorMembershipId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliverAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notice_schoolId_publishedAt_idx" ON "Notice"("schoolId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notice_schoolId_id_key" ON "Notice"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "NoticeAcknowledgement_schoolId_noticeId_membershipId_key" ON "NoticeAcknowledgement"("schoolId", "noticeId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "NoticeAcknowledgement_schoolId_id_key" ON "NoticeAcknowledgement"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ConsentRequest_schoolId_publishedAt_idx" ON "ConsentRequest"("schoolId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConsentRequest_schoolId_id_key" ON "ConsentRequest"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ConsentRecord_schoolId_requestId_learnerId_createdAt_idx" ON "ConsentRecord"("schoolId", "requestId", "learnerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConsentRecord_schoolId_id_key" ON "ConsentRecord"("schoolId", "id");

-- CreateIndex
CREATE INDEX "ConsultationSlot_schoolId_date_idx" ON "ConsultationSlot"("schoolId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ConsultationSlot_schoolId_staffMembershipId_date_startTime_key" ON "ConsultationSlot"("schoolId", "staffMembershipId", "date", "startTime");

-- CreateIndex
CREATE UNIQUE INDEX "ConsultationSlot_schoolId_id_key" ON "ConsultationSlot"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Appointment_schoolId_parentMembershipId_idx" ON "Appointment"("schoolId", "parentMembershipId");

-- CreateIndex
CREATE INDEX "Appointment_schoolId_slotId_idx" ON "Appointment"("schoolId", "slotId");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_schoolId_id_key" ON "Appointment"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Conversation_schoolId_staffMembershipId_idx" ON "Conversation"("schoolId", "staffMembershipId");

-- CreateIndex
CREATE INDEX "Conversation_schoolId_parentMembershipId_idx" ON "Conversation"("schoolId", "parentMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_schoolId_learnerId_parentMembershipId_staffMem_key" ON "Conversation"("schoolId", "learnerId", "parentMembershipId", "staffMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_schoolId_id_key" ON "Conversation"("schoolId", "id");

-- CreateIndex
CREATE INDEX "Message_schoolId_conversationId_sentAt_idx" ON "Message"("schoolId", "conversationId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_schoolId_id_key" ON "Message"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_schoolId_createdByMembershipId_fkey" FOREIGN KEY ("schoolId", "createdByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAcknowledgement" ADD CONSTRAINT "NoticeAcknowledgement_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAcknowledgement" ADD CONSTRAINT "NoticeAcknowledgement_schoolId_noticeId_fkey" FOREIGN KEY ("schoolId", "noticeId") REFERENCES "Notice"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAcknowledgement" ADD CONSTRAINT "NoticeAcknowledgement_schoolId_membershipId_fkey" FOREIGN KEY ("schoolId", "membershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRequest" ADD CONSTRAINT "ConsentRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRequest" ADD CONSTRAINT "ConsentRequest_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRequest" ADD CONSTRAINT "ConsentRequest_schoolId_createdByMembershipId_fkey" FOREIGN KEY ("schoolId", "createdByMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_schoolId_requestId_fkey" FOREIGN KEY ("schoolId", "requestId") REFERENCES "ConsentRequest"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_schoolId_parentMembershipId_fkey" FOREIGN KEY ("schoolId", "parentMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsultationSlot" ADD CONSTRAINT "ConsultationSlot_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsultationSlot" ADD CONSTRAINT "ConsultationSlot_schoolId_staffMembershipId_fkey" FOREIGN KEY ("schoolId", "staffMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_schoolId_slotId_fkey" FOREIGN KEY ("schoolId", "slotId") REFERENCES "ConsultationSlot"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_schoolId_parentMembershipId_fkey" FOREIGN KEY ("schoolId", "parentMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_schoolId_learnerId_fkey" FOREIGN KEY ("schoolId", "learnerId") REFERENCES "LearnerProfile"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_schoolId_parentMembershipId_fkey" FOREIGN KEY ("schoolId", "parentMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_schoolId_staffMembershipId_fkey" FOREIGN KEY ("schoolId", "staffMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_schoolId_conversationId_fkey" FOREIGN KEY ("schoolId", "conversationId") REFERENCES "Conversation"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_schoolId_authorMembershipId_fkey" FOREIGN KEY ("schoolId", "authorMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Hand-written (not expressible in Prisma).

-- One live (requested or confirmed) appointment per consultation slot.
CREATE UNIQUE INDEX "Appointment_one_live_per_slot" ON "Appointment" ("schoolId", "slotId")
  WHERE "status" IN ('requested', 'confirmed');

-- A slot ends after it starts; times are "HH:MM".
ALTER TABLE "ConsultationSlot" ADD CONSTRAINT "ConsultationSlot_times_check" CHECK (
  "startTime" ~ '^[0-2][0-9]:[0-5][0-9]$' AND "endTime" ~ '^[0-2][0-9]:[0-5][0-9]$'
  AND "startTime" < "endTime"
);

-- Office hours: "HH:MM", opening before closing.
ALTER TABLE "School" ADD CONSTRAINT "School_office_hours_check" CHECK (
  "officeHoursStart" ~ '^[0-2][0-9]:[0-5][0-9]$' AND "officeHoursEnd" ~ '^[0-2][0-9]:[0-5][0-9]$'
  AND "officeHoursStart" < "officeHoursEnd"
);

-- A withdrawn notice was published first.
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_withdrawn_check" CHECK (
  "withdrawnAt" IS NULL OR "publishedAt" IS NOT NULL
);

-- A closed consent request was published first.
ALTER TABLE "ConsentRequest" ADD CONSTRAINT "ConsentRequest_closed_check" CHECK (
  "closedAt" IS NULL OR "publishedAt" IS NOT NULL
);

-- A message is never delivered before it was sent.
ALTER TABLE "Message" ADD CONSTRAINT "Message_deliver_check" CHECK ("deliverAt" >= "sentAt");

-- A closed conversation has its time, an open one none.
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_closed_check" CHECK (
  ("status" = 'open' AND "closedAt" IS NULL) OR ("status" = 'closed' AND "closedAt" IS NOT NULL)
);
