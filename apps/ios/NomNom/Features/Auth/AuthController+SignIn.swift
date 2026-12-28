import Foundation

/// Sign in with Apple and the email one-time code flow.
extension AuthController {
    // MARK: - Sign in with Apple

    func signInWithApple(idToken: String, nonce: String, fullName: PersonNameComponents?) async {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        noticeMessage = nil
        defer { isWorking = false }

        do {
            // The name comes only on the first sign-in (account creation);
            // Better Auth stores it on the user, and the new profile takes it.
            var user: AppleSignIn.User?
            if let fullName {
                let name = AppleSignIn.Name(firstName: fullName.givenName, lastName: fullName.familyName)
                if name.firstName != nil || name.lastName != nil { user = AppleSignIn.User(name: name) }
            }
            let body = AppleSignIn(idToken: .init(token: idToken, nonce: nonce, user: user))
            let answer: AuthSignIn = try await API.post("/api/auth/sign-in/social", body: body)
            signedIn(answer)
        } catch {
            #if DEBUG
            print("Sign in with Apple error: \(error)")
            #endif
            errorMessage = Self.describe(error)
        }
    }

    // MARK: - Signing in

    func sendCode(to rawEmail: String) async {
        let email = rawEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard email.contains("@"), !email.hasPrefix("@"), !email.hasSuffix("@") else {
            errorMessage = "That doesn't look like an email address."
            return
        }

        isWorking = true
        errorMessage = nil
        noticeMessage = nil
        defer { isWorking = false }


        do {
            // Signing in and signing up are the same gesture: a new address gets
            // an account, its profile and any invites waiting for it.
            try await API.post("/api/auth/email-otp/send-verification-otp", body: ["email": email, "type": "sign-in"])
            awaitCode(sentTo: email)
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func verify(code rawCode: String) async {
        guard !isWorking else { return }
        guard case .code(let email) = step else { return }
        let code = rawCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard code.count >= 6 else {
            errorMessage = "The code is six digits."
            return
        }

        isWorking = true
        errorMessage = nil
        noticeMessage = nil
        defer { isWorking = false }

        do {
            let answer: AuthSignIn = try await API.post("/api/auth/sign-in/email-otp", body: ["email": email, "otp": code])
            signedIn(answer)
        } catch {
            #if DEBUG
            print("Auth verification error: \(error)")
            #endif
            errorMessage = Self.describe(error)
        }
    }

    /// Keeps the token (also read from `set-auth-token` by `API`) and shows the tabs.
    private func signedIn(_ answer: AuthSignIn) {
        if let token = answer.token { TokenStore.save(token) }
        SessionCache.userID = answer.user.id
        completeSignIn(userID: answer.user.id)
    }
}
