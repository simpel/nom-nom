import Foundation

/// Cook mode's per-step timers and ingredients: read from `recipes.instruction_details`.
/// The server's `analyze-recipe-steps` job fills it after a recipe is created or its
/// steps change.
extension FoodStore {

    /// The recipe's step details. Nil when the recipe has no steps or the background
    /// analysis hasn't finished yet (cook mode then shows text only).
    func stepDetails(for recipe: Recipe) async -> [RecipeStepDetail]? {
        // Filled by the background job; the next load picks it up.
        return recipe.currentStepDetails
    }
}
