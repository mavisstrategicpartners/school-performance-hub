-- CreateEnum
CREATE TYPE "InvitationKind" AS ENUM ('school', 'system_admin');

-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN     "kind" "InvitationKind" NOT NULL DEFAULT 'school',
ALTER COLUMN "schoolId" DROP NOT NULL;


-- Do not drop. Invariant: school invites have school + role; system admin invites have neither.
-- (G-26. Prisma cannot express this; it is enforced here, not in app code.)
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_kind_shape_check" CHECK (
  ("kind" = 'school' AND "schoolId" IS NOT NULL AND "role" IS NOT NULL)
  OR
  ("kind" = 'system_admin' AND "schoolId" IS NULL AND "role" IS NULL)
);
