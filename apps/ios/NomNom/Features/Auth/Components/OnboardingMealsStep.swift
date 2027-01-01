import SwiftUI

/// Onboarding step for notification preferences: a centred ScreenHeader and the two
/// settings as ListRow Toggle rows.
struct OnboardingMealsStep: View {
    @Binding var enablePush: Bool
    @Binding var enableEmail: Bool

    var body: some View {
        VStack(spacing: DS.Spacing.block) {
            ScreenHeader(
                "Notifications",
                summary: "Get told about invites, menu changes and meals to rate.",
                role: .moment
            )

            Card(layout: .list) {
                ListRow("Push notifications", meta: "Invites, menu changes, meals to rate",
                        trailing: .toggle($enablePush))
                ListRow("Email invitations", meta: "Party invites and dinner recaps",
                        trailing: .toggle($enableEmail))
            }

            Text("You can change these at any time in Settings.")
                .textStyle(.sansSm, tone: .tertiary, align: .center)
        }
    }
}
