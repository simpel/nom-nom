import SwiftUI

#if DEBUG
/// Debug builds only: a dropdown on the sign-in screen that signs in as a seeded
/// test user, no code needed. Without a local server it says so and offers a retry.
struct DevSignInMenu: View {
    @Environment(AuthController.self) private var auth
    @State private var users: [DevUser] = []
    @State private var isLoading = true

    var body: some View {
        Menu {
            if users.isEmpty {
                Section(isLoading ? "Loading test users" : "No test users. Start the web server and run pnpm db:seed:dev.") {
                    Button("Try again") { Task { await load() } }
                }
            } else {
                ForEach(users) { user in
                    Button(user.name) {
                        Task { await auth.signIn(as: user) }
                    }
                }
            }
        } label: {
            AppButtonLabel(
                "Sign in as test user",
                icon: "chevron.up.chevron.down",
                iconPosition: .end,
                variant: .secondary,
                appearance: .soft,
                size: .lg,
                fullWidth: true
            )
        }
        .buttonStyle(AppPressableButtonStyle())
        .disabled(auth.isWorking)
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        users = (try? await AuthController.devUsers()) ?? []
    }
}
#endif
