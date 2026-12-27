import { route } from "@/server/api/handler";
import { forbidden, notFound } from "@/server/api/errors";
import { canReadFiles, canWriteFiles } from "@/server/api/file-access";
import { deleteObject, parseKey, signedUrl } from "@/server/api/storage";

type Params = { key: string[] };

/** Redirects to a signed URL for the photo (valid an hour). `?json` returns `{ url }` instead. */
export const GET = route<Params>(async ({ user, req, params }) => {
  const key = params.key.join("/");
  const { area, ownerId } = parseKey(key);
  if (!(await canReadFiles(user, area, ownerId))) throw notFound("That photo");
  const url = await signedUrl(key);
  if (new URL(req.url).searchParams.has("json")) return { url };
  return Response.redirect(url, 302);
});

export const DELETE = route<Params>(async ({ user, params }) => {
  const key = params.key.join("/");
  const { area, ownerId } = parseKey(key);
  if (!(await canWriteFiles(user, area, ownerId))) throw forbidden();
  await deleteObject(key);
});
