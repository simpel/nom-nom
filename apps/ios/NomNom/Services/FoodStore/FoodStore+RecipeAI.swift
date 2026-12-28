import Foundation

/// Extracted recipe structure returned by the AI parsing service.
struct ParsedRecipeResult: Decodable {
    let name: String
    let serves: Int?
    let cuisine: String?
    let cuisineID: UUID?
    let cookingMethod: String?
    let cookingMethodID: UUID?
    let recipeKind: String?
    let recipeKindID: UUID?
    let effort: Int?
    let ingredientGroups: [IngredientGroup]
    let instructions: [String]
    let healthScore: Int?
    let healthVerdict: String?
    let healthRationale: String?
    let healthBreakdown: HealthBreakdown?

    var healthIndex: HealthIndex? {
        guard let score = healthScore, let verdict = healthVerdict, let rationale = healthRationale else {
            return nil
        }
        return HealthIndex(score: score, verdict: verdict, rationale: rationale, breakdown: healthBreakdown)
    }

    enum CodingKeys: String, CodingKey {
        case name
        case serves
        case cuisine
        case cuisineID = "cuisine_id"
        case cookingMethod = "cooking_method"
        case cookingMethodID = "cooking_method_id"
        case recipeKind = "recipe_kind"
        case recipeKindID = "recipe_kind_id"
        case effort
        case ingredientGroups = "ingredient_groups"
        case instructions
        case healthScore = "health_score"
        case healthVerdict = "health_verdict"
        case healthRationale = "health_rationale"
        case healthBreakdown = "health_breakdown"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        name = try container.decodeIfPresent(String.self, forKey: .name) ?? ""
        serves = try container.decodeIfPresent(Int.self, forKey: .serves)
        cuisine = try container.decodeIfPresent(String.self, forKey: .cuisine)
        cuisineID = try container.decodeIfPresent(UUID.self, forKey: .cuisineID)
        cookingMethod = try container.decodeIfPresent(String.self, forKey: .cookingMethod)
        cookingMethodID = try container.decodeIfPresent(UUID.self, forKey: .cookingMethodID)
        recipeKind = try container.decodeIfPresent(String.self, forKey: .recipeKind)
        recipeKindID = try container.decodeIfPresent(UUID.self, forKey: .recipeKindID)
        effort = try container.decodeIfPresent(Int.self, forKey: .effort)
        ingredientGroups = try container.decodeIfPresent([IngredientGroup].self, forKey: .ingredientGroups) ?? []
        instructions = try container.decodeIfPresent([String].self, forKey: .instructions) ?? []
        healthScore = try container.decodeIfPresent(Int.self, forKey: .healthScore)
        healthVerdict = try container.decodeIfPresent(String.self, forKey: .healthVerdict)
        healthRationale = try container.decodeIfPresent(String.self, forKey: .healthRationale)
        healthBreakdown = try container.decodeIfPresent(HealthBreakdown.self, forKey: .healthBreakdown)
    }
}

extension FoodStore {

    struct ParseRecipePayload: Encodable {
        struct ImageInput: Encodable {
            let data: String
            let mime_type: String
        }
        let images: [ImageInput]
    }

    /// Reads a recipe off one or more photos (`POST /api/v1/ai/parse-recipe`).
    func parseRecipeFromPhotos(_ photoDataList: [Data]) async throws -> ParsedRecipeResult {
        let imagesPayload = photoDataList.map { data in
            ParseRecipePayload.ImageInput(
                data: data.base64EncodedString(),
                mime_type: "image/jpeg"
            )
        }

        let payload = ParseRecipePayload(images: imagesPayload)

        do {
            return try await API.post("/api/v1/ai/parse-recipe", body: payload)
        } catch let error as APIError where error.code == "ai_failed" {
            throw StoreError(errorDescription: "Could not clearly identify a recipe in these photos. Try taking well-lit photos closer to the text.")
        }
    }

    struct GenerateRecipeImagePayload: Encodable {
        let recipe_id: String?
        /// The cover when this started ("" for none): the server attaches the photo only
        /// while it is still the cover, so a photo the person adds meanwhile wins.
        let expected_cover: String
        let name: String
        let cuisine: String?
        let ingredient_groups: [IngredientGroup]
        let instructions: [String]
    }

    struct GenerateRecipeImageResult: Decodable {
        let success: Bool
        let photoPath: String?
        let imageBase64: String?
        let resolvedDish: String?
        let resolvedElements: String?
        let resolvedGarnish: String?

        enum CodingKeys: String, CodingKey {
            case success
            case photoPath = "photo_path"
            case imageBase64 = "image_base64"
            case resolvedDish = "resolved_dish"
            case resolvedElements = "resolved_elements"
            case resolvedGarnish = "resolved_garnish"
        }
    }

    /// Asks `POST /api/v1/ai/generate-recipe-photo` for an editorial photo for an unphotographed recipe.
    @discardableResult
    func generateRecipeImage(for recipe: Recipe) async throws -> GenerateRecipeImageResult {
        generatingPhotoRecipeIDs.insert(recipe.id)
        defer { generatingPhotoRecipeIDs.remove(recipe.id) }
        Self.log.info("Generating AI recipe image for '\(recipe.name, privacy: .public)' (id: \(recipe.id, privacy: .public))")

        let payload = GenerateRecipeImagePayload(
            recipe_id: recipe.id.uuidString.lowercased(),
            expected_cover: (self.recipe(recipe.id) ?? recipe).photoPaths.first ?? "",
            name: recipe.name,
            cuisine: recipe.cuisine,
            ingredient_groups: recipe.ingredientGroups,
            instructions: recipe.instructions
        )

        let result: GenerateRecipeImageResult = try await API.post("/api/v1/ai/generate-recipe-photo", body: payload)

        // A photo the person picked meanwhile cancelled this; it must not be covered.
        try Task.checkCancellation()

        if let path = result.photoPath {
            if let b64 = result.imageBase64, let data = Data(base64Encoded: b64) {
                PhotoCache.shared.put(data, for: path)
            }

            var updated = recipe
            if !updated.photoPaths.contains(path) {
                updated.photoPaths = [path] + updated.photoPaths
            }
            upsertLocal(recipe: updated)
            reindex()
            Self.log.info("Successfully attached generated photo \(path, privacy: .public) to recipe \(recipe.id, privacy: .public)")
        }

        return result
    }
}


