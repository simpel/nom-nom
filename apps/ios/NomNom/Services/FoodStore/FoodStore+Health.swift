import Foundation

extension FoodStore {

    struct AnalyzeHealthPayload: Encodable {
        let recipe_id: String?
        let name: String
        let ingredient_groups: [IngredientGroup]
        let instructions: [String]
        let serves: Int?
        let cuisine: String?
    }

    /// Evaluates the nutritional health index of a recipe using scientific ingredient and cooking technique scoring.
    ///
    /// `POST /api/v1/ai/analyze-recipe-health` scores the stored recipe and saves the
    /// result on it (for its owner also the cuisine, kind and cooking method it found),
    /// so the owner's copy is re-read; anyone else's copy is updated in memory.
    @discardableResult
    func analyzeHealth(for recipe: Recipe) async throws -> HealthIndex {
        Self.log.info("Analyzing health for recipe '\(recipe.name, privacy: .public)' (id: \(recipe.id, privacy: .public), owner: \(recipe.ownerID?.uuidString ?? "nil", privacy: .public), current user: \(self.userID, privacy: .public))")

        let payload = AnalyzeHealthPayload(
            recipe_id: recipe.id.uuidString.lowercased(),
            name: recipe.name,
            ingredient_groups: recipe.ingredientGroups,
            instructions: recipe.instructions,
            serves: recipe.serves,
            cuisine: recipe.cuisine
        )

        let result: HealthIndex
        do {
            result = try await API.post("/api/v1/ai/analyze-recipe-health", body: payload)
            Self.log.info("Received health index: score=\(result.score), verdict=\(result.verdict, privacy: .public), rationale=\(result.rationale, privacy: .public)")
        } catch {
            Self.log.error("analyze-recipe-health failed: \(error.localizedDescription, privacy: .public)")
            throw error
        }

        if recipe.ownerID == userID {
            do {
                let updated: Recipe = try await API.get("/api/v1/recipes/\(recipe.id.uuidString.lowercased())")
                upsertLocal(recipe: updated)
                return result
            } catch {
                Self.log.error("Could not re-read recipe after health analysis: \(error.localizedDescription, privacy: .public). Updating in-memory recipe.")
            }
        }
        var localCopy = recipe
        localCopy.healthScore = result.score
        localCopy.healthVerdict = result.verdict
        localCopy.healthRationale = result.rationale
        localCopy.healthBreakdown = result.breakdown
        localCopy.canonicalIngredients = result.canonicalIngredients
        upsertLocal(recipe: localCopy)
        return result
    }
}
