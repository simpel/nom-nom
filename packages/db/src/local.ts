/** Whether a connection string points at this machine (or the `db` container next to it). */
export function isLocalDatabase(url: string | undefined): boolean {
  return /@(localhost|127\.0\.0\.1|db)(:\d+)?\//.test(url ?? "");
}
