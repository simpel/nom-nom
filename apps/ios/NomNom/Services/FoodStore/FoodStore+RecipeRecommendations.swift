import Foundation

extension FoodStore {

    private struct RecommendRequest: Encodable {
        let party_id: String
        let force: Bool
    }

    private struct RecommendResponse: Decodable {
        let recommendations: [PartyRecommendation]
    }

    /// The party's AI picks that resolve to a recipe the store knows, in rank order.
    func pickedRecipes(forParty partyID: UUID) -> [(recipe: Recipe, reason: String)] {
        (partyRecommendations[partyID] ?? []).compactMap { pick in
            recipe(pick.recipeID).map { ($0, pick.reason) }
        }
    }

    /// Asks `POST /api/v1/ai/recommend-party-recipes` for the party's picks (the server serves its own
    /// 24h cache). Any failure leaves the previous picks alone; an empty answer clears them
    /// so the Recipes tab falls back to safe bets.
    func refreshRecommendations(forParty partyID: UUID, force: Bool = false) async {
        do {
            let response: RecommendResponse = try await API.post(
                "/api/v1/ai/recommend-party-recipes",
                body: RecommendRequest(party_id: partyID.uuidString.lowercased(), force: force)
            )
            partyRecommendations[partyID] = response.recommendations
        } catch {
            Self.log.error("recommend-party-recipes failed: \(error.localizedDescription, privacy: .public)")
        }
    }
}
