import SwiftUI

/// A Pro-only view for someone without Pro (`design-system/components/Pro/README.md`,
/// ProGate): straight on the view's ground, a `serif-md` title ("Insights are part of
/// Nom Nom Pro"), one sentence, up to four checked benefits, "Unlock with Pro"
/// (`pro solid lg`, full width) and a ghost "Not now" when `onDismiss` is given.
///
/// With Pro the gate is just `content`. Put it around the whole view (a ProView), not
/// around a block inside a free view: that is a locked ProCard. The real content is not
/// built, so nothing is loaded for someone who can't see it.
struct ProGate<Content: View>: View {
    let title: String
    var message: String?
    var benefits: [String]
    var onDismiss: (() -> Void)?
    @ViewBuilder let content: () -> Content

    @Environment(EntitlementStore.self) private var entitlements
    @State private var showPaywall = false

    init(
        _ title: String,
        message: String? = nil,
        benefits: [String] = [],
        onDismiss: (() -> Void)? = nil,
        @ViewBuilder content: @escaping () -> Content
    ) {
        self.title = title
        self.message = message
        self.benefits = benefits
        self.onDismiss = onDismiss
        self.content = content
    }

    var body: some View {
        if entitlements.hasProAccess {
            content()
        } else {
            ScrollView { pitch }
                .proPaywall(isPresented: $showPaywall)
        }
    }

    private var pitch: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s4) {
            VStack(alignment: .leading, spacing: DS.Spacing.s2) {
                Text(title).textStyle(.serifMd).accessibilityAddTraits(.isHeader)
                if let message {
                    Text(message).textStyle(.sansMd, tone: .secondary)
                }
            }
            if !benefits.isEmpty {
                VStack(alignment: .leading, spacing: DS.Spacing.s2_5) {
                    ForEach(benefits.prefix(4), id: \.self) { benefit in
                        HStack(alignment: .firstTextBaseline, spacing: DS.Spacing.s2_5) {
                            Image(systemName: "checkmark")
                                .textStyle(.sansSm, weight: .semibold)
                                .foregroundStyle(DS.Color.proText)
                                .accessibilityHidden(true)
                            Text(benefit).textStyle(.sansMd)
                        }
                    }
                }
            }
            VStack(spacing: DS.Spacing.s1) {
                AppButton("Unlock with Pro", variant: .pro, size: .lg, fullWidth: true) {
                    showPaywall = true
                }
                if let onDismiss {
                    AppButton("Not now", variant: .secondary, appearance: .ghost, size: .lg, fullWidth: true) {
                        onDismiss()
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, DS.Spacing.gutter)
        .padding(.vertical, DS.Spacing.s6)
    }
}
