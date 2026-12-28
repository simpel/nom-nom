import Foundation

extension FoodStore {

    func toggleFavorite(recipe: Recipe) async {
        if isFavorite(recipe: recipe) {
            await unfavoriteRecipe(recipe)
        } else {
            await favoriteRecipe(recipe)
        }
    }

    func favoriteRecipe(_ recipe: Recipe) async {
        guard !isFavorite(recipe: recipe) else { return }

        // Optimistic local update
        let optimisticFavorite = RecipeFavorite(
            recipeID: recipe.id,
            userID: userID
        )
        recipeFavorites.append(optimisticFavorite)
        reindex()

        do {
            let created: RecipeFavorite = try await API.post("/api/v1/recipe-favorites",
                                                             body: ["recipe_id": recipe.id.uuidString.lowercased()])

            if let idx = recipeFavorites.firstIndex(where: { $0.id == optimisticFavorite.id }) {
                recipeFavorites[idx] = created
            }
            reindex()
            errorMessage = nil
        } catch {
            // Rollback optimistic update
            recipeFavorites.removeAll { $0.id == optimisticFavorite.id }
            reindex()
            errorMessage = Self.describe(error)
        }
    }

    func unfavoriteRecipe(_ recipe: Recipe) async {
        guard isFavorite(recipe: recipe) else { return }

        // Optimistic local update
        let removed = recipeFavorites.filter { $0.recipeID == recipe.id && $0.userID == userID }
        recipeFavorites.removeAll { $0.recipeID == recipe.id && $0.userID == userID }
        reindex()

        do {
            // `id` is the recipe's: the server deletes the caller's favourite of it.
            try await API.delete("/api/v1/recipe-favorites/\(recipe.id.uuidString.lowercased())")

            errorMessage = nil
        } catch {
            // Rollback optimistic update
            recipeFavorites.append(contentsOf: removed)
            reindex()
            errorMessage = Self.describe(error)
        }
    }
}
