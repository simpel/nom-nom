import Foundation
import Security

/// The signed-in session's bearer token, kept in the keychain.
///
/// Better Auth hands it back in the `set-auth-token` header on sign-in; the
/// app sends it as `Authorization: Bearer …` on every request. It lasts 60
/// days and is extended while the app is used, so there is no refresh step.
enum TokenStore {
    private static let service = "casa.nomnom.session"
    private static let account = "bearer"

    /// Read once from the keychain, then served from memory.
    nonisolated(unsafe) private static var cached: String??

    static var token: String? {
        if let cached { return cached }
        let value = read()
        cached = .some(value)
        return value
    }

    static func save(_ token: String) {
        guard token != self.token else { return }
        delete()
        let item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
            kSecValueData as String: Data(token.utf8)
        ]
        SecItemAdd(item as CFDictionary, nil)
        cached = .some(token)
    }

    static func clear() {
        delete()
        cached = .some(nil)
    }

    private static func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}
