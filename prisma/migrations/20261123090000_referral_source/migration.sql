-- CreateEnum
CREATE TYPE "ReferralSource" AS ENUM ('manual', 'risk', 'verification', 'pacing');

-- AlterTable
ALTER TABLE "Referral" ADD COLUMN     "source" "ReferralSource" NOT NULL DEFAULT 'manual',
ADD COLUMN     "sourceLabel" TEXT,
ADD COLUMN     "sourceRef" TEXT;


-- A started-from-somewhere referral names its source; a manual one has none.
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_source_check" CHECK (
  ("source" = 'manual' AND "sourceRef" IS NULL)
  OR ("source" = 'risk' AND "sourceRef" IS NULL AND "sourceLabel" IS NOT NULL)
  OR ("source" IN ('verification', 'pacing') AND "sourceRef" IS NOT NULL AND "sourceLabel" IS NOT NULL)
);
