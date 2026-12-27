/** An error the API turns into a JSON response with this status. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code?: string) => new ApiError(400, message, code);
export const unauthorized = () => new ApiError(401, "Sign in first.", "unauthorized");
/** Use for rows the caller may see but not change. */
export const forbidden = (message = "You can't do that.") => new ApiError(403, message, "forbidden");
/** Use for rows that don't exist AND rows the caller may not see, so ids don't leak. */
export const notFound = (what = "That") => new ApiError(404, `${what} was not found.`, "not_found");
export const conflict = (message: string, code?: string) => new ApiError(409, message, code);
export const paymentRequired = () => new ApiError(402, "This needs Nom Nom Pro.", "pro_required");
