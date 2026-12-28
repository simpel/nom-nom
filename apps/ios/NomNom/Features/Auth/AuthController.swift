import AuthenticationServices
import CryptoKit
import Foundation
import Observation

/// Session state for the whole app.
///
/// Supports native Sign in with Apple and email one-time code (OTP).
@MainActor
@Observable
final class AuthController {

    enum Phase: Equatable {
        /// Before the stored session (if any) has been read back.
        case loading
        case signedOut
        case signedIn(userID: UUID)
    }

    /// Where the sign-in form is: collecting an address, or collecting the code
    /// that was just mailed to it.
    enum Step: Equatable {
        case email
        case code(sentTo: String)
    }

    private(set) var phase: Phase = .loading
    private(set) var step: Step = .email
    /// True while a sign-in, sign-out or deletion is in flight. Set by the extensions
    /// in `AuthController+SignIn.swift` and `AuthController+Account.swift`.
    var isWorking = false
    var errorMessage: String?
    /// A non-error line for the sign-in screen, e.g. confirming the account was deleted.
    var noticeMessage: String?

    @ObservationIgnored private var listener: Task<Void, Never>?

    var userID: UUID? {
        if case .signedIn(let id) = phase { return id }
        return nil
    }

    /// Address the code went to, for the "we sent a code to …" line.
    var pendingEmail: String? {
        if case .code(let address) = step { return address }
        return nil
    }

    init(phase: Phase = .loading, step: Step = .email) {
        self.phase = phase
        self.step = step
    }

    static var preview: AuthController {
        AuthController(phase: .signedIn(userID: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!))
    }

    /// Moves to the signed-in phase, back on the address step for the next sign-out.
    func completeSignIn(userID: UUID) {
        phase = .signedIn(userID: userID)
        step = .email
    }

    /// Drops to the signed-out phase on the address step.
    func completeSignOut() {
        phase = .signedOut
        step = .email
    }

    /// Shows the code field once a code is on its way to `email`.
    func awaitCode(sentTo email: String) {
        step = .code(sentTo: email)
    }

    // MARK: - Lifecycle

    /// Restores a previous sign-in on launch and listens for the server
    /// rejecting the session later (`API` posts `.apiSessionExpired` on a 401).
    ///
    /// A stored token is checked with `get-session` before the tabs show, so an
    /// expired or revoked session lands on sign-in instead of failing every
    /// request. Offline, the stored session is trusted until the server says no.
    func start() {
        guard listener == nil else { return }
        listener = Task { [weak self] in
            await self?.restoreSession()
            for await _ in NotificationCenter.default.notifications(named: .apiSessionExpired) {
                self?.completeSignOut()
            }
        }
    }

    private func restoreSession() async {
        #if DEBUG
        // Headless runs can't type a code: `-dev-token <token>` signs in with a
        // token from the local server (see DevSelfCheck). Compiled out of release.
        if let token = LaunchArgumentsParser.parse().devToken { TokenStore.save(token) }
        #endif
        guard TokenStore.token != nil else {
            phase = .signedOut
            return
        }
        do {
            let current: AuthSession? = try await API.get("/api/auth/get-session")
            if let current {
                completeSignIn(userID: current.user.id)
                SessionCache.userID = current.user.id
            } else {
                TokenStore.clear()
                completeSignOut()
            }
        } catch APIError.offline {
            if let id = SessionCache.userID { completeSignIn(userID: id) } else { phase = .signedOut }
        } catch {
            TokenStore.clear()
            completeSignOut()
        }
    }

    /// Stops mirroring the session. The listener otherwise lives as long as the controller.
    func stop() {
        listener?.cancel()
        listener = nil
    }

    /// Back to the address field, e.g. after a typo in the email.
    func startOver() {
        step = .email
        errorMessage = nil
    }
}
