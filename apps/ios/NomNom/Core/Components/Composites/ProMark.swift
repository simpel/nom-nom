import SwiftUI

/// The one way to say "this is Pro" (`design-system/components/Pro/README.md`): the
/// word "Pro" in `pro-text`, `sans-sm` semibold. It ends the title row of a ProCard and a
/// ProLinkCard, never over the title, and never on a view that is Pro all through.
struct ProMark: View {
    var label = "Pro"

    var body: some View {
        Text(label)
            .textStyle(.sansSm, tone: nil, weight: .semibold)
            .foregroundStyle(DS.Color.proText)
            .accessibilityLabel(label == "Pro" ? "Nom Nom Pro" : "\(label), Nom Nom Pro")
    }
}

