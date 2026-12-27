/**
 * `pnpm db:seed`: reference data every environment needs (categories,
 * taxonomy terms, rating tags, default AI models). Safe to re-run: rows are
 * upserted by key. Production runs it after `migrate deploy`.
 *
 * `pnpm db:seed:dev`: also the dev fixtures in ./dev (11 people, none of them admins: ADMIN_EMAILS decides that; 5 parties,
 * 40 recipes, 58 meals with ratings and notifications). Local databases only.
 * Photo paths in the fixtures point at objects that are not in local storage;
 * the app shows its no-photo fallback for them.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { prisma } from "../../src/index";
import { insertRows } from "./insert-rows";

const here = new URL(".", import.meta.url);
const load = (path: string) => JSON.parse(readFileSync(new URL(path, here), "utf8"));

/** Model per AI feature; features without a row use the defaults. */
const AI_DEFAULTS = [
  { feature_id: "default-text", model_name: "gpt-6-luna" },
  { feature_id: "default-image", model_name: "gpt-image-2" },
];

/** Dev fixtures in insert order (parents first) with each table's key. */
const DEV_TABLES: [file: string, table: string, key: string[]][] = [
  ["users", "users", ["id"]],
  ["profiles", "profiles", ["id"]],
  ["parties", "parties", ["id"]],
  ["party_members", "party_members", ["id"]],
  ["party_followers", "party_followers", ["id"]],
  ["recipes", "recipes", ["id"]],
  ["meals", "meals", ["id"]],
  ["meal_parties", "meal_parties", ["id"]],
  ["meal_ratings", "meal_ratings", ["id"]],
  ["notifications", "notifications", ["id"]],
];

function isLocal(url: string | undefined): boolean {
  return /@(localhost|127\.0\.0\.1|db)(:\d+)?\//.test(url ?? "");
}

async function main() {
  const dev = process.argv.includes("--dev");

  const counts = {
    categories: await insertRows(prisma, "categories", load("reference/categories.json"), ["id"]),
    taxonomy_terms: await insertRows(prisma, "taxonomy_terms", load("reference/taxonomy-terms.json"), ["id"]),
    rating_tags: await insertRows(prisma, "rating_tags", load("reference/rating-tags.json"), ["id"]),
    // Only fills gaps: an admin's choice on /admin/ai-config is kept.
    ai_feature_configs: await prisma.aiFeatureConfig
      .createMany({
        data: AI_DEFAULTS.map((d) => ({ featureId: d.feature_id, modelName: d.model_name })),
        skipDuplicates: true,
      })
      .then((r) => r.count),
  };
  console.log("reference:", counts);

  if (!dev) return;
  if (!isLocal(process.env.DATABASE_URL)) {
    throw new Error("Refusing to load dev fixtures into a database that is not local.");
  }
  for (const [file, table, key] of DEV_TABLES) {
    const n = await insertRows(prisma, table, load(`dev/${file}.json`), key);
    console.log(`dev: ${table} ${n}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
