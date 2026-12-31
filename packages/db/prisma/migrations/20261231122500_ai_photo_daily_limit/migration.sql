-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "ai_photo_limited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ai_photo_used_at" TIMESTAMP(3);

