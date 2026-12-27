import { prisma } from "@nom-nom/db";
import type { Caller } from "./handler";
import { canReadRecipe, canSeeMeal, isPartyMember, visibleParties } from "./access";
import type { Area } from "./storage";

/** Who may read objects under `area/ownerId/` (the old storage policies). */
export async function canReadFiles(user: Caller, area: Area, ownerId: string): Promise<boolean> {
  switch (area) {
    case "category-photos":
    case "profile-photos": // profiles are readable by every signed-in user
      return true;
    case "meal-photos":
      return canSeeMeal(user.id, ownerId);
    case "recipe-photos":
      return canReadRecipe(user.id, ownerId);
    case "party-photos":
      return (await prisma.party.count({ where: { id: ownerId, ...visibleParties(user.id, user.email) } })) > 0;
  }
}

/** Who may add and remove objects under `area/ownerId/`. */
export async function canWriteFiles(user: Caller, area: Area, ownerId: string): Promise<boolean> {
  switch (area) {
    case "category-photos":
      return user.role === "admin";
    case "profile-photos":
      return ownerId === user.id;
    case "meal-photos":
      return (await prisma.meal.count({ where: { id: ownerId, createdBy: user.id } })) > 0;
    case "recipe-photos":
      return (await prisma.recipe.count({ where: { id: ownerId, ownerId: user.id } })) > 0;
    case "party-photos":
      return isPartyMember(user.id, ownerId);
  }
}
