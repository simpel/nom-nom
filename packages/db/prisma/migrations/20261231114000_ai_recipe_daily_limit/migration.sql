-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "ai_recipe_limited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ai_recipe_used_at" TIMESTAMP(3);

