import Foundation

extension FoodStore {
    struct GenerateMealImagePayload: Encodable {
        let meal_id: String
        let name: String
        let cuisine: String?
        let ingredient_groups: [IngredientGroup]
        let instructions: [String]
    }

    /// `POST /api/v1/ai/generate-meal-photo`: the meal's recipe plated and laid for eating
    /// (cutlery, a napkin and a drink) on the same oak table as recipe photos. The server
    /// saves it under `meal-photos/<meal>/` and puts it first in `meals.photo_paths`.
    /// It reads only `meal_id`; the rest of the payload is ignored.
    @discardableResult
    func generateMealImage(for meal: Meal, recipe: Recipe) async throws -> GenerateRecipeImageResult {
        generatingPhotoMealIDs.insert(meal.id)
        defer { generatingPhotoMealIDs.remove(meal.id) }
        Self.log.info("Generating AI meal image for meal \(meal.id, privacy: .public) ('\(recipe.name, privacy: .public)')")

        let payload = GenerateMealImagePayload(
            meal_id: meal.id.uuidString.lowercased(),
            name: meal.title ?? recipe.name,
            cuisine: recipe.cuisine,
            ingredient_groups: recipe.ingredientGroups,
            instructions: recipe.instructions
        )

        let result: GenerateRecipeImageResult = try await API.post("/api/v1/ai/generate-meal-photo", body: payload)

        if let path = result.photoPath {
            if let b64 = result.imageBase64, let data = Data(base64Encoded: b64) {
                PhotoCache.shared.put(data, for: path)
            }
            var updated = self.meal(meal.id) ?? meal
            if !updated.photoPaths.contains(path) {
                updated.photoPaths = [path] + updated.photoPaths
            }
            upsertLocal(meal: updated)
            reindex()
        }

        return result
    }
}
