import SwiftUI

/// Turns Nom Nom Pro on for free, shown in place of the paywall while
/// `BillingConfig.paymentsEnabled` is off: the paywall's header and features, and a pinned
/// "Get Pro" (`pro solid lg`). No plans, prices or purchases.
struct ProSignUpSheet: View {
    @Environment(FoodStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var isClaiming = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            SheetBody {
                // ScreenHeader README: the paywall is a moment (centred).
                ScreenHeader(
                    "Know what your table loves",
                    summary: "Taste profiles for your group and meal suggestions they will eat, free with your account.",
                    role: .moment
                )
                ProFeatureList()
            }
            .safeAreaInset(edge: .bottom) { footer }
            .screenTitle("", displayMode: .inline)
            .sheetCloseToolbar()
            .alert("Something went wrong", isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )) {
                Button("OK") { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
        }
        .dsSheet()
    }

    private var footer: some View {
        AppButton("Get Pro", variant: .pro, size: .lg, fullWidth: true, isLoading: isClaiming) {
            Task { await claim() }
        }
        // The paywall footer's padding.
        .padding(.horizontal, DS.Spacing.s5)
        .padding(.top, DS.Spacing.s4)
        .padding(.bottom, DS.Spacing.s2)
        .background(DS.Color.sheet)
    }

    private func claim() async {
        isClaiming = true
        defer { isClaiming = false }
        do {
            try await store.claimPro()
            dismiss()
        } catch {
            errorMessage = FoodStore.describe(error)
        }
    }
}

#Preview {
    NomNomPreview {
        ProSignUpSheet()
    }
}
