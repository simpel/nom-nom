import { z } from "zod";
import { route } from "@/server/api/handler";
import { badRequest, forbidden } from "@/server/api/errors";
import { canWriteFiles } from "@/server/api/file-access";
import { AREAS, putObject } from "@/server/api/storage";

const MAX_BYTES = 15 * 1024 * 1024;
const fields = z.object({ area: z.enum(AREAS), owner_id: z.string().min(1).max(80) });

/**
 * Upload a photo: multipart form with `area`, `owner_id` and `file`.
 * Returns `{ key }`; store it on the row (e.g. PATCH a meal's photo_paths).
 */
export const POST = route(async ({ user, req }) => {
  const form = await req.formData().catch(() => {
    throw badRequest("Send the photo as multipart/form-data.");
  });
  const { area, owner_id } = fields.parse({ area: form.get("area"), owner_id: form.get("owner_id") });
  const file = form.get("file");
  if (!(file instanceof Blob)) throw badRequest("Add the photo as `file`.");
  if (file.size > MAX_BYTES) throw badRequest("Photos can be at most 15 MB.");
  if (!(await canWriteFiles(user, area, owner_id))) throw forbidden();

  const key = await putObject(area, owner_id, new Uint8Array(await file.arrayBuffer()), file.type);
  return { key };
});
