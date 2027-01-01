import SwiftUI

/// What Nom Nom Pro brings, as checked ListRows: shared by the paywall and the free sign-up.
struct ProFeatureList: View {
    private static let features = [
        "Unlimited meal suggestions",
        "What your party likes and doesn\u{2019}t",
        "Each person\u{2019}s taste profile",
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
