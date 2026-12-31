import SwiftUI

extension View {
    /// Presents the way into Nom Nom Pro. Every "Unlock with Pro" button (ProCard,
    /// ProGate) opens it.
    func proPaywall(isPresented: Binding<Bool>) -> some View {
        sheet(isPresented: isPresented) { ProUnlockSheet() }
    }
}

/// The paywall when Pro is paid for, the free sign-up while payments are off
/// (`BillingConfig.paymentsEnabled`). Applies a purchase or restore to the entitlement
/// store and closes.
struct ProUnlockSheet: View {
    @Environment(EntitlementStore.self) private var entitlements
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        if BillingConfig.paymentsEnabled {
            InsightsPaywallSheet(
                onPurchaseCompleted: { info in
                    entitlements.apply(info)
                    dismiss()
                },
                onRestoreCompleted: { info in
                    entitlements.apply(info)
                    dismiss()
                }
            )
        } else {
            ProSignUpSheet()
        }
    }
}
