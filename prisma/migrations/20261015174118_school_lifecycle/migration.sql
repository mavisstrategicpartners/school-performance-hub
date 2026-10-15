-- CreateEnum
CREATE TYPE "SchoolStatus" AS ENUM ('active', 'suspended');

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "status" "SchoolStatus" NOT NULL DEFAULT 'active',
ADD COLUMN     "suspendedAt" TIMESTAMP(3);

