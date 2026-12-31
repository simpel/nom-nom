import Foundation
import Observation
import RevenueCat

/// Source of truth for Nom Nom Pro entitlement state.
///
/// Pro comes from the account's profile on the server (`apply(_: Profile?)`, fed by
/// `RootView`) and, with `BillingConfig.paymentsEnabled`, from RevenueCat.
///
/// Ties RevenueCat's `appUserID` to the signed-in user's id (lowercase, as the server
/// stores it, so the RevenueCat webhook finds the profile) via `signIn`/`signOut`
/// (called from `RootView` as `AuthController.userID` changes), and stays current
/// afterwards via `PurchasesDelegate` pushes.
@Observable
@MainActor
final class EntitlementStore: NSObject, PurchasesDelegate {
    static let shared = EntitlementStore()

    /// What RevenueCat says; always false while payments are off.
    private var hasPurchase = false
    /// What the server says: a free sign-up, or the purchase its webhook mirrored.
    private var hasServerPro = false

    /// Either source; `isPro` is this, unless a debug build overrides it.
    var isEntitled: Bool { hasPurchase || hasServerPro }
    private(set) var customerInfo: CustomerInfo?

    var isPro: Bool {
        #if DEBUG
        return debugProOverride ?? isEntitled
        #else
        return isEntitled
        #endif
    }

    #if DEBUG
    private static let debugProKey = "debug.proOverride"

    /// Debug builds only: forces Pro on (`true`) or off (`false`); `nil` follows the account.
    /// Persisted so it survives relaunches. Toggled from Settings → Debug tools.
    var debugProOverride: Bool? = {
        UserDefaults.standard.object(forKey: debugProKey) as? Bool
    }() {
        didSet {
            if let debugProOverride {
                UserDefaults.standard.set(debugProOverride, forKey: Self.debugProKey)
            } else {
                UserDefaults.standard.removeObject(forKey: Self.debugProKey)
            }
        }
    }
    #endif

    private override init() {
        super.init()
    }

    func signIn(userID: UUID) async {
        guard BillingConfig.paymentsEnabled else { return }
        if let (info, _) = try? await Purchases.shared.logIn(userID.uuidString.lowercased()) {
            apply(info)
        }
    }

    func signOut() async {
        hasServerPro = false
        guard BillingConfig.paymentsEnabled else { return }
        _ = try? await Purchases.shared.logOut()
        customerInfo = nil
        hasPurchase = false
    }

    func apply(_ info: CustomerInfo) {
        customerInfo = info
        hasPurchase = info.entitlements[BillingConfig.entitlementID]?.isActive == true
    }

    func apply(_ profile: Profile?) {
        hasServerPro = profile?.hasPro ?? false
    }

    // MARK: - PurchasesDelegate

    nonisolated func purchases(_ purchases: Purchases, receivedUpdated customerInfo: CustomerInfo) {
        Task { @MainActor in
            self.apply(customerInfo)
        }
    }
}
