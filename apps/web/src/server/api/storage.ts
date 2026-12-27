import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { badRequest } from "./errors";

/**
 * Photos live in one private S3-compatible bucket (SeaweedFS locally, Hetzner
 * Object Storage in production), under `<area>/<ownerId>/<file>`:
 *
 *   meal-photos/<mealId>/…      recipe-photos/<recipeId>/…
 *   party-photos/<partyId>/…    profile-photos/<userId>/…
 *   category-photos/<slug>/…    (readable by anyone)
 *
 * The owner id decides who may read and write the object (files route). Rows
 * store the key, e.g. `meals.photo_paths`. Reads are short-lived signed URLs.
 */
export const AREAS = ["meal-photos", "recipe-photos", "party-photos", "profile-photos", "category-photos"] as const;
export type Area = (typeof AREAS)[number];

const env = process.env;
const bucket = () => env.S3_BUCKET ?? "nomnom-files";

let client: S3Client | undefined;
function s3(): S3Client {
  client ??= new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION ?? "hel1",
    forcePathStyle: env.S3_FORCE_PATH_STYLE !== "false",
    credentials:
      env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
        : undefined,
  });
  return client;
}

/** Splits a key into its area and owner id, or throws 400 for anything else. */
export function parseKey(key: string): { area: Area; ownerId: string } {
  const [area, ownerId, file, ...rest] = key.split("/");
  if (!AREAS.includes(area as Area) || !ownerId || !file || rest.length || key.includes("..")) {
    throw badRequest("Not a file key.");
  }
  return { area: area as Area, ownerId };
}

/** True when every key belongs to `area/ownerId/`: check keys a client asks to store on a row. */
export function keysBelongTo(keys: string[], area: Area, ownerId: string): boolean {
  return keys.every((key) => {
    try {
      const parsed = parseKey(key);
      return parsed.area === area && parsed.ownerId === ownerId;
    } catch {
      return false;
    }
  });
}

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/webp": "webp" };

export async function putObject(area: Area, ownerId: string, bytes: Uint8Array, contentType: string): Promise<string> {
  const ext = EXTENSIONS[contentType];
  if (!ext) throw badRequest("Photos must be JPEG, PNG, HEIC or WebP.");
  const key = `${area}/${ownerId}/${randomUUID()}.${ext}`;
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: bytes, ContentType: contentType }));
  return key;
}

export async function signedUrl(key: string, expiresIn = 3600): Promise<string> {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn });
}

export async function deleteObject(key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

/** Removes everything under `area/ownerId/` (a deleted meal, recipe, party or user). */
export async function deletePrefix(area: Area, ownerId: string): Promise<void> {
  const Prefix = `${area}/${ownerId}/`;
  let ContinuationToken: string | undefined;
  do {
    const page = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix, ContinuationToken }));
    const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
    if (keys.length) await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: keys } }));
    ContinuationToken = page.NextContinuationToken;
  } while (ContinuationToken);
}
