import Foundation

extension FoodStore {
    /// Turns Nom Nom Pro on for free (`POST /api/v1/me/pro`), which the server allows only
    /// while payments are off. The profile it returns unlocks Pro through `EntitlementStore`.
    func claimPro() async throws {
        let updated: Profile = try await API.post("/api/v1/me/pro", body: API.Empty())
        profiles[updated.id] = updated
        EntitlementStore.shared.apply(updated)
    }
}
