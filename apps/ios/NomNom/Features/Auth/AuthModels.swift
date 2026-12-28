import Foundation

/// `GET /api/auth/get-session`: the signed-in user, or `null`.
struct AuthSession: Decodable {
    struct User: Decodable { let id: UUID }
    let user: User
}

/// What Better Auth answers a sign-in with. The token also arrives in the
/// `set-auth-token` header, which `API` stores on any answer.
struct AuthSignIn: Decodable {
    struct User: Decodable { let id: UUID }
    let token: String?
    let user: User
}

/// `POST /api/auth/sign-in/social` with Apple's native ID token.
struct AppleSignIn: Encodable {
    struct Name: Encodable {
        let firstName: String?
        let lastName: String?
    }
    struct User: Encodable { let name: Name }
    struct IDToken: Encodable {
        let token: String
        let nonce: String
        let user: User?
    }
    var provider = "apple"
    let idToken: IDToken
}

/// The last signed-in user id, so an offline launch can still open the app
/// with its cached session. Not a secret: the token stays in the keychain.
enum SessionCache {
    private static let key = "session.userID"
    static var userID: UUID? {
        get { UserDefaults.standard.string(forKey: key).flatMap(UUID.init(uuidString:)) }
        set { UserDefaults.standard.set(newValue?.uuidString, forKey: key) }
    }
}
