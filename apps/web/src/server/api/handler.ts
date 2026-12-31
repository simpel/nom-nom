import { z, ZodError } from "zod";
import { db, prisma } from "@nom-nom/db";
import { auth } from "@/lib/auth";
import { ApiError, badRequest, unauthorized } from "./errors";
import { toJson } from "./serialize";

/** The signed-in caller of an /api/v1 route. */
export type Caller = { id: string; email: string; role: string };

export type ApiContext<P> = {
  user: Caller;
  req: Request;
  params: P;
  /** The request's JSON body, validated by `schema`. */
  body: <S extends z.ZodType>(schema: S) => Promise<z.infer<S>>;
  /** The query string, validated by `schema`. */
  query: <S extends z.ZodType>(schema: S) => z.infer<S>;
};

type Handler<P> = (ctx: ApiContext<P>) => Promise<unknown>;

/**
 * Wraps an /api/v1 route handler: the caller must be signed in (a bearer token
 * from the app or the admin's cookie), errors become `{ error, code }` JSON
 * with the right status, and the result is sent as JSON in the database's
 * snake_case shape (see `toJson`). Return `null`/`undefined` for 204, or a
 * `Response` to send it as is.
 *
 *   export const GET = route<{ id: string }>(async ({ user, params }) => …)
 */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: Request, ctx?: { params?: Promise<P> }): Promise<Response> => {
    try {
      const user = await authenticate(req);
      const params = ((await ctx?.params) ?? {}) as P;
      const result = await handler({
        user,
        req,
        params,
        body: async (schema) => schema.parse(await readJson(req)),
        query: (schema) => schema.parse(Object.fromEntries(new URL(req.url).searchParams)),
      });
      if (result instanceof Response) return result;
      if (result === undefined || result === null) return new Response(null, { status: 204 });
      return Response.json(toJson(result));
    } catch (error) {
      return errorResponse(error);
    }
  };
}

async function authenticate(req: Request): Promise<Caller> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session || session.user.banned) throw unauthorized();
  return { id: session.user.id, email: session.user.email.toLowerCase(), role: session.user.role ?? "user" };
}

async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw badRequest("The body is not valid JSON.");
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return Response.json(
      { error: "Some fields are not valid.", code: "invalid", issues: error.issues },
      { status: 400 },
    );
  }
  // Unique and foreign-key violations are the caller's mistake, not ours.
  // Prisma 7 has its own codes; Prisma 8 passes on Postgres's (`sqlState`).
  const { code, sqlState } = (error ?? {}) as { code?: string; sqlState?: string };
  if (code === "P2002" || sqlState === "23505") return Response.json({ error: "That already exists.", code: "duplicate" }, { status: 409 });
  if (code === "P2003" || sqlState === "23503") return Response.json({ error: "A linked row does not exist.", code: "invalid_reference" }, { status: 400 });
  // A malformed id in the path is just a row that doesn't exist.
  if (code === "P2023" || code === "22P02" || sqlState === "22P02" || /invalid input syntax for type uuid/.test(String((error as Error)?.message))) {
    return Response.json({ error: "That was not found.", code: "not_found" }, { status: 404 });
  }
  if (code === "P2025") return Response.json({ error: "That was not found.", code: "not_found" }, { status: 404 });
  console.error("[api] unhandled error", error);
  return Response.json({ error: "Something went wrong.", code: "internal" }, { status: 500 });
}

/** Common validators. */
export const uuid = z.uuid();
export const idParam = z.object({ id: z.uuid() });

export { db, prisma };
