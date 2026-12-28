import Foundation

/// Fetches the same server-aggregated ingredient taste profile the web admin dashboards
/// render (`GET /api/v1/recipes/flavor-profile`, the old `get_flavor_profile`), so this app doesn't recompute loved/polarizing/disliked
/// stats itself from raw ingredient text.
extension FoodStore {

    /// Aggregate ingredient taste profile for a party's shared meal history.
    func fetchFlavorProfile(forParty partyID: UUID) async throws -> [FlavorProfileEntry] {
        try await fetchFlavorProfile(scope: "party", id: partyID)
    }

    /// Aggregate ingredient taste profile for one rater's own meal history.
    func fetchFlavorProfile(for rater: RaterRef) async throws -> [FlavorProfileEntry] {
        try await fetchFlavorProfile(scope: "person", id: rater.id)
    }

    private func fetchFlavorProfile(scope: String, id: UUID) async throws -> [FlavorProfileEntry] {
        do {
            return try await API.get("/api/v1/recipes/flavor-profile",
                                     query: ["scope": scope, "id": id.uuidString.lowercased()])
        } catch {
            Self.log.error("Failed to fetch flavor profile (scope: \(scope, privacy: .public)): \(error.localizedDescription)")
            throw error
        }
    }
}
