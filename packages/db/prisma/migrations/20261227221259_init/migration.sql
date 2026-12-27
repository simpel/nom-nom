-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "unit_system" AS ENUM ('metric', 'imperial');

-- CreateEnum
CREATE TYPE "apns_environment" AS ENUM ('sandbox', 'production');

-- CreateEnum
CREATE TYPE "rating_tag_group" AS ENUM ('flavour', 'texture', 'cooking', 'feel', 'why');

-- CreateEnum
CREATE TYPE "rating_trait" AS ENUM ('cooked', 'crust', 'saucy', 'raw', 'meat_fish', 'starch', 'smoky');

-- CreateEnum
CREATE TYPE "invite_status" AS ENUM ('pending', 'accepted', 'declined');

-- CreateEnum
CREATE TYPE "notification_kind" AS ENUM ('rating_request', 'rating_received', 'party_invite', 'party_joined', 'party_followed', 'recipe_liked');

-- CreateEnum
CREATE TYPE "generation_type" AS ENUM ('party_insight', 'member_match', 'recipe_health', 'recipe_photo', 'recipe_parse', 'recipe_embed', 'profile_insight', 'ingredient_canonicalize', 'recipe_steps', 'party_recommendation', 'recipe_tweaks', 'meal_photo');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "banned" BOOLEAN DEFAULT false,
    "ban_reason" TEXT,
    "ban_expires" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "impersonated_by" UUID,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" UUID NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" UUID NOT NULL,
    "display_name" TEXT NOT NULL DEFAULT '',
    "first_name" TEXT NOT NULL DEFAULT '',
    "last_name" TEXT NOT NULL DEFAULT '',
    "photo_path" TEXT,
    "onboarding_completed_at" TIMESTAMP(3),
    "unit_system" "unit_system",
    "notify_meal_invite" BOOLEAN NOT NULL DEFAULT true,
    "notify_meal_rating" BOOLEAN NOT NULL DEFAULT true,
    "notify_party_invite" BOOLEAN NOT NULL DEFAULT true,
    "notify_party_activity" BOOLEAN NOT NULL DEFAULT true,
    "notify_recipe_like" BOOLEAN NOT NULL DEFAULT true,
    "notify_via_push" BOOLEAN NOT NULL DEFAULT true,
    "notify_via_email" BOOLEAN NOT NULL DEFAULT false,
    "subscription_status" TEXT,
    "subscription_expires_at" TIMESTAMP(3),
    "revenuecat_app_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eaters" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eaters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "apns_token" TEXT NOT NULL,
    "environment" "apns_environment" NOT NULL DEFAULT 'sandbox',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "photo_path" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxonomy_terms" (
    "id" UUID NOT NULL,
    "dimension" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "embedding" vector(1536),
    "rating_traits" "rating_trait"[] DEFAULT ARRAY[]::"rating_trait"[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "taxonomy_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredient_vocabulary" (
    "id" UUID NOT NULL,
    "canonical_name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "category_id" UUID,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "embedding" vector(1536),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ingredient_vocabulary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rating_tags" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "is_positive" BOOLEAN NOT NULL,
    "scored" BOOLEAN NOT NULL DEFAULT true,
    "verdicts" SMALLINT[],
    "trait" "rating_trait",
    "tag_group" "rating_tag_group" NOT NULL,
    "sort" SMALLINT NOT NULL,

    CONSTRAINT "rating_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_feature_configs" (
    "feature_id" TEXT NOT NULL,
    "model_name" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_feature_configs_pkey" PRIMARY KEY ("feature_id")
);

-- CreateTable
CREATE TABLE "recipes" (
    "id" UUID NOT NULL,
    "owner_id" UUID,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "effort" SMALLINT,
    "serves" INTEGER,
    "cuisine" TEXT,
    "cuisine_id" UUID,
    "recipe_kind_id" UUID,
    "cooking_method_id" UUID,
    "ingredient_groups" JSONB NOT NULL DEFAULT '[]',
    "instructions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "instruction_details" JSONB,
    "canonical_ingredients" JSONB DEFAULT '[]',
    "photo_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recipe_photo_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "health_score" INTEGER,
    "health_verdict" TEXT,
    "health_rationale" TEXT,
    "health_breakdown" JSONB,
    "embedding" vector(1536),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_ingredients_canonical" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "raw_text" TEXT NOT NULL,
    "canonical_ingredient_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipe_ingredients_canonical_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_favorites" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipe_favorites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meals" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "created_by" UUID,
    "title" TEXT,
    "eaten_on" DATE NOT NULL DEFAULT CURRENT_DATE,
    "notes" TEXT NOT NULL DEFAULT '',
    "photo_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "effort" SMALLINT,
    "repeat_desire" SMALLINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_ratings" (
    "id" UUID NOT NULL,
    "meal_id" UUID NOT NULL,
    "rater_id" UUID,
    "eater_id" UUID,
    "reaction" SMALLINT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "plate" SMALLINT,
    "again" SMALLINT,
    "note" TEXT,
    "score" DECIMAL(4,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_invites" (
    "id" UUID NOT NULL,
    "meal_id" UUID NOT NULL,
    "inviter_id" UUID,
    "invitee_id" UUID,
    "invitee_email" TEXT,
    "status" "invite_status" NOT NULL DEFAULT 'pending',
    "responded_at" TIMESTAMP(3),
    "reminded_at" TIMESTAMP(3),
    "remind_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_score_tweaks" (
    "meal_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_score_tweaks_pkey" PRIMARY KEY ("meal_id")
);

-- CreateTable
CREATE TABLE "parties" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "invite_code" TEXT NOT NULL,
    "photo_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_members" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "party_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_followers" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "party_followers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_invites" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "inviter_id" UUID,
    "invitee_id" UUID,
    "invitee_email" TEXT,
    "status" "invite_status" NOT NULL DEFAULT 'pending',
    "responded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "party_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_parties" (
    "id" UUID NOT NULL,
    "meal_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_recipe_notes" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "updated_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "party_recipe_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_recommendations" (
    "party_id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "rank" SMALLINT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "party_recommendations_pkey" PRIMARY KEY ("party_id","recipe_id")
);

-- CreateTable
CREATE TABLE "party_insights" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "summary_sentence" TEXT,
    "food_profile" TEXT,
    "recommendations" JSONB NOT NULL DEFAULT '[]',
    "top_ingredients" JSONB,
    "ways_of_cooking" JSONB,
    "member_matches" JSONB,
    "health_analysis" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "party_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_insights" (
    "id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "summary_sentence" TEXT,
    "food_profile" TEXT,
    "recommendations" JSONB NOT NULL DEFAULT '[]',
    "top_ingredients" JSONB,
    "ways_of_cooking" JSONB,
    "health_analysis" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "notification_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "meal_id" UUID,
    "party_id" UUID,
    "recipe_id" UUID,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generation_logs" (
    "id" UUID NOT NULL,
    "generation_type" "generation_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "target_id" UUID,
    "prompt" TEXT,
    "response" TEXT,
    "status" TEXT NOT NULL,
    "error_message" TEXT,
    "model_used" TEXT,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "generation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "verifications_identifier_idx" ON "verifications"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "profiles_revenuecat_app_user_id_key" ON "profiles"("revenuecat_app_user_id");

-- CreateIndex
CREATE INDEX "eaters_owner_id_sort_index_idx" ON "eaters"("owner_id", "sort_index");

-- CreateIndex
CREATE UNIQUE INDEX "device_tokens_user_id_apns_token_key" ON "device_tokens"("user_id", "apns_token");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "taxonomy_terms_dimension_slug_key" ON "taxonomy_terms"("dimension", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "ingredient_vocabulary_canonical_name_key" ON "ingredient_vocabulary"("canonical_name");

-- CreateIndex
CREATE INDEX "ingredient_vocabulary_category_id_idx" ON "ingredient_vocabulary"("category_id");

-- CreateIndex
CREATE INDEX "recipes_is_public_idx" ON "recipes"("is_public");

-- CreateIndex
CREATE INDEX "recipes_cuisine_idx" ON "recipes"("cuisine");

-- CreateIndex
CREATE INDEX "recipes_recipe_kind_id_idx" ON "recipes"("recipe_kind_id");

-- CreateIndex
CREATE INDEX "recipes_cooking_method_id_idx" ON "recipes"("cooking_method_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_owner_id_normalized_name_key" ON "recipes"("owner_id", "normalized_name");

-- CreateIndex
CREATE INDEX "recipe_ingredients_canonical_canonical_ingredient_id_idx" ON "recipe_ingredients_canonical"("canonical_ingredient_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_ingredients_canonical_recipe_id_raw_text_canonical_i_key" ON "recipe_ingredients_canonical"("recipe_id", "raw_text", "canonical_ingredient_id");

-- CreateIndex
CREATE INDEX "recipe_favorites_user_id_idx" ON "recipe_favorites"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_favorites_recipe_id_user_id_key" ON "recipe_favorites"("recipe_id", "user_id");

-- CreateIndex
CREATE INDEX "meals_created_by_eaten_on_idx" ON "meals"("created_by", "eaten_on" DESC);

-- CreateIndex
CREATE INDEX "meals_recipe_id_idx" ON "meals"("recipe_id");

-- CreateIndex
CREATE INDEX "meal_ratings_meal_id_idx" ON "meal_ratings"("meal_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_ratings_meal_id_rater_id_key" ON "meal_ratings"("meal_id", "rater_id") WHERE (rater_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "meal_ratings_meal_id_eater_id_key" ON "meal_ratings"("meal_id", "eater_id") WHERE (eater_id IS NOT NULL);

-- CreateIndex
CREATE INDEX "meal_invites_invitee_id_status_idx" ON "meal_invites"("invitee_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "meal_invites_meal_id_invitee_id_key" ON "meal_invites"("meal_id", "invitee_id") WHERE (invitee_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "meal_invites_meal_id_invitee_email_key" ON "meal_invites"("meal_id", "invitee_email") WHERE (invitee_id IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "parties_invite_code_key" ON "parties"("invite_code");

-- CreateIndex
CREATE INDEX "parties_created_by_idx" ON "parties"("created_by");

-- CreateIndex
CREATE INDEX "parties_is_public_idx" ON "parties"("is_public");

-- CreateIndex
CREATE INDEX "party_members_user_id_idx" ON "party_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "party_members_party_id_user_id_key" ON "party_members"("party_id", "user_id");

-- CreateIndex
CREATE INDEX "party_followers_user_id_idx" ON "party_followers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "party_followers_party_id_user_id_key" ON "party_followers"("party_id", "user_id");

-- CreateIndex
CREATE INDEX "party_invites_invitee_id_status_idx" ON "party_invites"("invitee_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "party_invites_party_id_invitee_id_key" ON "party_invites"("party_id", "invitee_id") WHERE (invitee_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "party_invites_party_id_invitee_email_key" ON "party_invites"("party_id", "invitee_email") WHERE (invitee_id IS NULL);

-- CreateIndex
CREATE INDEX "meal_parties_party_id_idx" ON "meal_parties"("party_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_parties_meal_id_party_id_key" ON "meal_parties"("meal_id", "party_id");

-- CreateIndex
CREATE INDEX "party_recipe_notes_recipe_id_idx" ON "party_recipe_notes"("recipe_id");

-- CreateIndex
CREATE UNIQUE INDEX "party_recipe_notes_party_id_recipe_id_key" ON "party_recipe_notes"("party_id", "recipe_id");

-- CreateIndex
CREATE INDEX "party_recommendations_party_id_rank_idx" ON "party_recommendations"("party_id", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "party_insights_party_id_key" ON "party_insights"("party_id");

-- CreateIndex
CREATE UNIQUE INDEX "profile_insights_profile_id_key" ON "profile_insights"("profile_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "generation_logs_created_at_idx" ON "generation_logs"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eaters" ADD CONSTRAINT "eaters_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_vocabulary" ADD CONSTRAINT "ingredient_vocabulary_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "taxonomy_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cuisine_id_fkey" FOREIGN KEY ("cuisine_id") REFERENCES "taxonomy_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_recipe_kind_id_fkey" FOREIGN KEY ("recipe_kind_id") REFERENCES "taxonomy_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_cooking_method_id_fkey" FOREIGN KEY ("cooking_method_id") REFERENCES "taxonomy_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients_canonical" ADD CONSTRAINT "recipe_ingredients_canonical_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients_canonical" ADD CONSTRAINT "recipe_ingredients_canonical_canonical_ingredient_id_fkey" FOREIGN KEY ("canonical_ingredient_id") REFERENCES "ingredient_vocabulary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_favorites" ADD CONSTRAINT "recipe_favorites_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_favorites" ADD CONSTRAINT "recipe_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meals" ADD CONSTRAINT "meals_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meals" ADD CONSTRAINT "meals_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_rater_id_fkey" FOREIGN KEY ("rater_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_eater_id_fkey" FOREIGN KEY ("eater_id") REFERENCES "eaters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_invites" ADD CONSTRAINT "meal_invites_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_invites" ADD CONSTRAINT "meal_invites_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_invites" ADD CONSTRAINT "meal_invites_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_score_tweaks" ADD CONSTRAINT "meal_score_tweaks_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_score_tweaks" ADD CONSTRAINT "meal_score_tweaks_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parties" ADD CONSTRAINT "parties_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_members" ADD CONSTRAINT "party_members_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_members" ADD CONSTRAINT "party_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_followers" ADD CONSTRAINT "party_followers_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_followers" ADD CONSTRAINT "party_followers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_invites" ADD CONSTRAINT "party_invites_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_invites" ADD CONSTRAINT "party_invites_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_invites" ADD CONSTRAINT "party_invites_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_parties" ADD CONSTRAINT "meal_parties_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_parties" ADD CONSTRAINT "meal_parties_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_recipe_notes" ADD CONSTRAINT "party_recipe_notes_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_recipe_notes" ADD CONSTRAINT "party_recipe_notes_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_recipe_notes" ADD CONSTRAINT "party_recipe_notes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_recommendations" ADD CONSTRAINT "party_recommendations_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_recommendations" ADD CONSTRAINT "party_recommendations_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_insights" ADD CONSTRAINT "party_insights_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_insights" ADD CONSTRAINT "profile_insights_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Written by hand: Prisma cannot express CHECK constraints and ignores them
-- when it diffs, so they stay put across later migrations.
--
-- No HNSW index on the embedding columns: at this size an exact scan is fast,
-- and Prisma would plan a DROP INDEX for one in every later migration. Add one
-- (and delete that DROP from each later migration) if searches get slow.
-- ---------------------------------------------------------------------------

-- Names are never blank.
ALTER TABLE "eaters" ADD CONSTRAINT "eaters_name_check" CHECK (length(btrim("name")) > 0);
ALTER TABLE "parties" ADD CONSTRAINT "parties_name_check" CHECK (length(btrim("name")) > 0);
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_name_check" CHECK (length(btrim("name")) > 0);
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_normalized_name_check" CHECK (length(btrim("normalized_name")) > 0);
ALTER TABLE "ingredient_vocabulary" ADD CONSTRAINT "ingredient_vocabulary_canonical_name_check" CHECK (length(btrim("canonical_name")) > 0);
ALTER TABLE "taxonomy_terms" ADD CONSTRAINT "taxonomy_terms_text_check" CHECK (length(btrim("dimension")) > 0 AND length(btrim("slug")) > 0 AND length(btrim("name")) > 0);
-- `cooked` is a rating trait but not one a taxonomy term carries.
ALTER TABLE "taxonomy_terms" ADD CONSTRAINT "taxonomy_terms_rating_traits_check" CHECK (NOT ('cooked' = ANY ("rating_traits")));

-- Ranges.
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_effort_check" CHECK ("effort" BETWEEN 0 AND 3);
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_ingredient_groups_is_array" CHECK (jsonb_typeof("ingredient_groups") = 'array');
ALTER TABLE "meals" ADD CONSTRAINT "meals_effort_check" CHECK ("effort" BETWEEN 0 AND 3);
ALTER TABLE "meals" ADD CONSTRAINT "meals_repeat_desire_check" CHECK ("repeat_desire" BETWEEN 0 AND 2);
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_reaction_check" CHECK ("reaction" BETWEEN -1 AND 5);
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_plate_check" CHECK ("plate" BETWEEN 0 AND 3);
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_again_check" CHECK ("again" BETWEEN 0 AND 2);

-- A rating is by a person or for an eater, never both.
ALTER TABLE "meal_ratings" ADD CONSTRAINT "meal_ratings_one_source" CHECK ("rater_id" IS NULL OR "eater_id" IS NULL);

-- An invite names an account or an email, and emails are stored lower-cased.
ALTER TABLE "meal_invites" ADD CONSTRAINT "meal_invites_invitee_identified" CHECK ("invitee_id" IS NOT NULL OR "invitee_email" IS NOT NULL);
ALTER TABLE "meal_invites" ADD CONSTRAINT "meal_invites_email_lower" CHECK ("invitee_email" = lower("invitee_email"));
ALTER TABLE "party_invites" ADD CONSTRAINT "party_invites_invitee_identified" CHECK ("invitee_id" IS NOT NULL OR "invitee_email" IS NOT NULL);
ALTER TABLE "party_invites" ADD CONSTRAINT "party_invites_email_lower" CHECK ("invitee_email" = lower("invitee_email"));
