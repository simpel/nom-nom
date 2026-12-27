-- DropForeignKey
ALTER TABLE "meal_invites" DROP CONSTRAINT "meal_invites_inviter_id_fkey";

-- DropForeignKey
ALTER TABLE "meal_ratings" DROP CONSTRAINT "meal_ratings_eater_id_fkey";

-- DropForeignKey
ALTER TABLE "meal_ratings" DROP CONSTRAINT "meal_ratings_rater_id_fkey";

-- DropForeignKey
ALTER TABLE "meals" DROP CONSTRAINT "meals_created_by_fkey";

-- DropForeignKey
ALTER TABLE "parties" DROP CONSTRAINT "parties_created_by_fkey";

-- DropForeignKey
ALTER TABLE "party_invites" DROP CONSTRAINT "party_invites_inviter_id_fkey";

-- DropForeignKey
ALTER TABLE "recipes" DROP CONSTRAINT "recipes_owner_id_fkey";

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meals" ADD CONSTRAINT "meals_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_rater_id_fkey" FOREIGN KEY ("rater_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_eater_id_fkey" FOREIGN KEY ("eater_id") REFERENCES "eaters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_invites" ADD CONSTRAINT "meal_invites_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parties" ADD CONSTRAINT "parties_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_invites" ADD CONSTRAINT "party_invites_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
