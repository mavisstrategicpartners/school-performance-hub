-- CreateEnum
CREATE TYPE "PacingNoteKind" AS ENUM ('comment', 'acknowledgement', 'response');

-- CreateTable
CREATE TABLE "PacingNote" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classSubjectId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "week" INTEGER NOT NULL,
    "kind" "PacingNoteKind" NOT NULL,
    "body" TEXT,
    "authorMembershipId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PacingNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PacingNote_schoolId_termId_classSubjectId_idx" ON "PacingNote"("schoolId", "termId", "classSubjectId");

-- CreateIndex
CREATE UNIQUE INDEX "PacingNote_schoolId_id_key" ON "PacingNote"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "PacingNote" ADD CONSTRAINT "PacingNote_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacingNote" ADD CONSTRAINT "PacingNote_schoolId_classSubjectId_fkey" FOREIGN KEY ("schoolId", "classSubjectId") REFERENCES "ClassSubject"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacingNote" ADD CONSTRAINT "PacingNote_schoolId_termId_fkey" FOREIGN KEY ("schoolId", "termId") REFERENCES "Term"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacingNote" ADD CONSTRAINT "PacingNote_schoolId_authorMembershipId_fkey" FOREIGN KEY ("schoolId", "authorMembershipId") REFERENCES "Membership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Shape of a note (not expressible in Prisma): comments and responses carry text; an
-- acknowledgement may be bare.
ALTER TABLE "PacingNote" ADD CONSTRAINT "PacingNote_body_check" CHECK (
  "kind" = 'acknowledgement' OR ("body" IS NOT NULL AND length(btrim("body")) > 0)
);

ALTER TABLE "PacingNote" ADD CONSTRAINT "PacingNote_week_check" CHECK ("week" BETWEEN 1 AND 20);
