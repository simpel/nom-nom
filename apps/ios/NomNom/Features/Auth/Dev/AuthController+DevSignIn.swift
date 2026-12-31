import Foundation

#if DEBUG
/// A seeded test account (`packages/db/prisma/seed/dev/users.json`).
struct DevUser: Decodable, Identifiable {
    let id: UUID
    let name: String
    let email: String
}

/// Signing in as a test user without a code. The endpoint only exists on a local
/// `next dev` server, and this code is compiled out of release builds.
extension AuthController {
    static func devUsers() async throws -> [DevUser] {
        try await API.get("/api/dev/sign-in")
    }

    func signIn(as user: DevUser) async {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        noticeMessage = nil
        defer { isWorking = false }

        do {
            let answer: AuthSignIn = try await API.post("/api/dev/sign-in", body: ["email": user.email])
            signedIn(answer)
        } catch {
            errorMessage = Self.describe(error)
        }
    }
}
#endif
