import Foundation

/// Sign-out and account deletion.
extension AuthController {
    func signOut() async {
        isWorking = true
        defer { isWorking = false }
        // A failed sign-out is usually the network, and leaving the user
        // apparently signed in with no way back is worse than dropping the
        // local session; the server's copy then simply expires.
        try? await API.post("/api/auth/sign-out")
        TokenStore.clear()
        SessionCache.userID = nil
        completeSignOut()
    }

    /// Deletes this account and everything in it, permanently.
    ///
    /// Required by App Store Review Guideline 5.1.1(v) — an app that creates
    /// accounts has to let a person delete one without leaving it.
    ///
    /// `DELETE /api/v1/me` removes the caller's own account (photos, rows, the
    /// user), read from the caller's token, so there is nothing here to name
    /// and therefore nothing to get wrong.
    ///
    /// Returns whether it worked, so the view can stay put and show the error
    /// rather than dismissing as though something had happened.
    @discardableResult
    func deleteAccount() async -> Bool {
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }

        do {
            try await API.delete("/api/v1/me")
        } catch {
            errorMessage = Self.describeDeletion(error)
            return false
        }

        // The account and its sessions are gone; only the local token is left.
        TokenStore.clear()
        SessionCache.userID = nil
        completeSignOut()
        noticeMessage = "Your account was deleted."
        return true
    }
}
