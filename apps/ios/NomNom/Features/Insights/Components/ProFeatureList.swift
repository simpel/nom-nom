import SwiftUI

/// What Nom Nom Pro brings, as checked ListRows: shared by the paywall and the free sign-up.
struct ProFeatureList: View {
    private static let features = [
        "Unlimited meal suggestions",
        "Detailed group taste insights",
        "AI-powered flavor profiles",
        "Priority support",
    ]

    var body: some View {
        Card(layout: .list) {
            ForEach(Self.features, id: \.self) { feature in
                ListRow(feature, leading: .icon("checkmark"), size: .sm)
            }
        }
    }
}
