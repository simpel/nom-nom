import Foundation

/// Body for `POST /api/v1/recipes`. The server sets the owner and ignores the
/// columns it owns (normalized name, health score, deleted flag).
struct NewRecipe: Encodable {
    let owner_id: UUID?
    let name: String
    let normalized_name: String
    let ingredient_groups: [IngredientGroup]
    let instructions: [String]
    let photo_paths: [String]
    let recipe_photo_paths: [String]
    let effort: Int?
    let cuisine: String?
    let cuisine_id: UUID?
    let cooking_method_id: UUID?
    let serves: Int?
    let health_score: Int?
    let health_verdict: String?
    let health_rationale: String?
    let health_breakdown: HealthBreakdown?
    let recipe_kind_id: UUID?
    let is_public: Bool
    let is_deleted: Bool

    init(
        ownerID: UUID?,
        name: String,
        ingredientGroups: [IngredientGroup] = [],
        instructions: [String] = [],
        photoPaths: [String] = [],
        recipePhotoPaths: [String] = [],
        effort: EffortLevel? = nil,
        cuisine: String? = nil,
        cuisineID: UUID? = nil,
        cookingMethodID: UUID? = nil,
        serves: Int? = nil,
        healthScore: Int? = nil,
        healthVerdict: String? = nil,
        healthRationale: String? = nil,
        healthBreakdown: HealthBreakdown? = nil,
        recipeKindID: UUID? = nil,
        isPublic: Bool = true,
        isDeleted: Bool = false
    ) {
        self.owner_id = ownerID
        self.name = name.trimmedName
        self.normalized_name = name.normalizedForMatching
        self.ingredient_groups = ingredientGroups
        self.instructions = instructions
        self.photo_paths = photoPaths
        self.recipe_photo_paths = recipePhotoPaths
        self.effort = effort?.rawValue
        self.cuisine = cuisine?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false ? cuisine : nil
        self.cuisine_id = cuisineID
        self.cooking_method_id = cookingMethodID
        self.serves = serves
        self.health_score = healthScore
        self.health_verdict = healthVerdict
        self.health_rationale = healthRationale
        self.health_breakdown = healthBreakdown
        self.recipe_kind_id = recipeKindID
        self.is_public = isPublic
        self.is_deleted = isDeleted
    }
}

/// Patch for a recipe rename.
struct RecipeNamePatch: Encodable {
    let name: String
    let normalized_name: String

    init(name: String) {
        self.name = name.trimmedName
        self.normalized_name = name.normalizedForMatching
    }
}

/// Patch for recipe cover photos.
struct RecipePhotosPatch: Encodable {
    let photo_paths: [String]
}

struct RecipeContentPatch: Encodable {
    let ingredient_groups: [IngredientGroup]
    let instructions: [String]
    let recipe_photo_paths: [String]
    let effort: Int?
    let cuisine: String?
    let cuisine_id: UUID?
    let cooking_method_id: UUID?
    let serves: Int?
    let is_public: Bool
    let is_deleted: Bool
    let health_score: Int?
    let health_verdict: String?
    let health_rationale: String?
    let health_breakdown: HealthBreakdown?
    let recipe_kind_id: UUID?

    init(
        ingredientGroups: [IngredientGroup],
        instructions: [String],
        recipe_photo_paths: [String],
        effort: EffortLevel? = nil,
        cuisine: String? = nil,
        cuisineID: UUID? = nil,
        cookingMethodID: UUID? = nil,
        serves: Int? = nil,
        isPublic: Bool = true,
        isDeleted: Bool = false,
        healthScore: Int? = nil,
        healthVerdict: String? = nil,
        healthRationale: String? = nil,
        healthBreakdown: HealthBreakdown? = nil,
        recipeKindID: UUID? = nil
    ) {
        self.ingredient_groups = ingredientGroups
        self.instructions = instructions
        self.recipe_photo_paths = recipe_photo_paths
        self.effort = effort?.rawValue
        self.cuisine = cuisine?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false ? cuisine : nil
        self.cuisine_id = cuisineID
        self.cooking_method_id = cookingMethodID
        self.serves = serves
        self.is_public = isPublic
        self.is_deleted = isDeleted
        self.health_score = healthScore
        self.health_verdict = healthVerdict
        self.health_rationale = healthRationale
        self.health_breakdown = healthBreakdown
        self.recipe_kind_id = recipeKindID
    }
}

/// Patch for updating recipe health score and rationale.
struct RecipeHealthPatch: Encodable {
    let health_score: Int?
    let health_verdict: String?
    let health_rationale: String?
    let health_breakdown: HealthBreakdown?
    let canonical_ingredients: [String]?
}
