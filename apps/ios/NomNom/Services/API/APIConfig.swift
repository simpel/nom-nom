import Foundation

/// Where the app's backend lives: the Next.js app in `apps/web`, which serves
/// sign-in under `/api/auth` and the app's API under `/api/v1`.
///
/// Debug talks to `pnpm --filter web dev` on the Mac (the simulator shares the
/// Mac's loopback, so `127.0.0.1` reaches it; a physical device needs the Mac's
/// LAN address). A workspace on another port, or a device, sets the
/// `NOMNOM_API_URL` environment variable in the scheme instead.
enum APIConfig {
    #if DEBUG
    static let baseURL: URL = {
        if let override = ProcessInfo.processInfo.environment["NOMNOM_API_URL"],
           let url = URL(string: override) {
            return url
        }
        return URL(string: "http://127.0.0.1:3060")!
    }()
    #else
    static let baseURL = URL(string: "https://www.nomnom.casa")!
    #endif
}
