import Foundation

extension FoodStore {

    func findOrCreateRecipe(
        named name: String,
        cuisine: String? = nil,
        cuisineID: UUID? = nil,
        cookingMethodID: UUID? = nil,
        recipeKindID: UUID? = nil,
        serves: Int? = nil,
        isPublic: Bool = true
    ) async throws -> Recipe {
        let key = name.normalizedForMatching

        if let existing = myRecipes.first(where: { $0.normalizedName == key }) {
            return existing
        }

        // The server returns the caller's recipe with this name when one exists
        // (bringing back one they deleted), so a race needs no second lookup.
        let created: Recipe = try await API.post("/api/v1/recipes", body: NewRecipe(
            ownerID: nil,
            name: name,
            cuisine: cuisine,
            cuisineID: cuisineID,
            cookingMethodID: cookingMethodID,
            serves: serves,
            recipeKindID: recipeKindID,
            isPublic: isPublic
        ))
        upsertLocal(recipe: created)
        reindex()
        return created
    }

    func rename(recipe: Recipe, to newName: String) async {
        guard recipe.ownerID == userID else { return }
        let trimmed = newName.trimmedName
        guard !trimmed.isEmpty, trimmed != recipe.name else { return }
        do {
            let updated: Recipe = try await API.patch("/api/v1/recipes/\(recipe.id.uuidString.lowercased())",
                                                      body: RecipeNamePatch(name: trimmed))
            upsertLocal(recipe: updated)
            errorMessage = nil
        } catch let error as APIError where error.status == 409 {
            errorMessage = "You already have a recipe called “\(trimmed)”."
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func applyRecipe(_ draft: RecipeDraft, to recipe: Recipe) async throws {
        guard recipe.ownerID == userID else { return }
        let effortToSave = draft.effort ?? recipe.effort
        let cuisineToSave = draft.cuisine ?? recipe.cuisine
        let servesToSave = draft.serves ?? recipe.serves
        let isPublicToSave = draft.isPublic
        let cleanGroups = draft.ingredientGroups.cleaned
        let cleanInstructions = draft.instructions
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        // The server removes photos the PATCH drops from the recipe.
        for path in draft.removedPhotoPaths {
            PhotoCache.shared.forget(path)
        }
        var newPaths: [String] = []
        for p in draft.existingPhotoPaths where !newPaths.contains(p) {
            newPaths.append(p)
        }
        for data in draft.addedPhotoData {
            let path = try await API.upload(data, area: StorageArea.recipeBucket, ownerID: recipe.id)
            PhotoCache.shared.put(data, for: path)
            if !newPaths.contains(path) {
                newPaths.append(path)
            }
        }

        // Renaming or regrouping keeps the health score; changing what goes in resets it.
        let ingredientsChanged = recipe.ingredients != cleanGroups.allIngredients || recipe.instructions != cleanInstructions
        let healthScoreToSave = ingredientsChanged ? nil : recipe.healthScore
        let healthVerdictToSave = ingredientsChanged ? nil : recipe.healthVerdict
        let healthRationaleToSave = ingredientsChanged ? nil : recipe.healthRationale
        let healthBreakdownToSave = ingredientsChanged ? nil : recipe.healthBreakdown

        let cuisineIDToSave = draft.cuisineID ?? recipe.cuisineID
        let cookingMethodIDToSave = draft.cookingMethodID ?? recipe.cookingMethodID
        let recipeKindIDToSave = draft.recipeKindID ?? recipe.recipeKindID

        guard ingredientsChanged ||
              recipe.ingredientGroups != cleanGroups ||
              recipe.recipePhotoPaths != newPaths ||
              recipe.effort != effortToSave ||
              recipe.cuisine != cuisineToSave ||
              recipe.cuisineID != cuisineIDToSave ||
              recipe.cookingMethodID != cookingMethodIDToSave ||
              recipe.recipeKindID != recipeKindIDToSave ||
              recipe.serves != servesToSave ||
              recipe.isPublic != isPublicToSave else { return }

        let updated: Recipe = try await API.patch("/api/v1/recipes/\(recipe.id.uuidString.lowercased())", body: RecipeContentPatch(
                ingredientGroups: cleanGroups,
                instructions: cleanInstructions,
                recipe_photo_paths: newPaths,
                effort: effortToSave,
                cuisine: cuisineToSave,
                cuisineID: cuisineIDToSave,
                cookingMethodID: cookingMethodIDToSave,
                serves: servesToSave,
                isPublic: isPublicToSave,
                healthScore: healthScoreToSave,
                healthVerdict: healthVerdictToSave,
                healthRationale: healthRationaleToSave,
                healthBreakdown: healthBreakdownToSave,
                recipeKindID: recipeKindIDToSave
            ))
        upsertLocal(recipe: updated)
        if ingredientsChanged {
            Self.log.info("Reset health score for recipe \(recipe.id, privacy: .public) due to modified ingredients or instructions.")
            if !cleanGroups.isEmpty {
                Task { try? await analyzeHealth(for: updated) }
            }
        }
    }

    func deleteRecipeObject(_ path: String) async {
        PhotoCache.shared.forget(path)
        do {
            try await API.deleteFiles([path])
        } catch {
            Self.log.error("could not remove recipe photo \(path, privacy: .public): \(error.localizedDescription, privacy: .public)")
        }
    }

    func applyCoverPhotos(_ draft: PhotosDraft, to recipe: Recipe) async throws {
        guard recipe.ownerID == userID else { return }
        // The server removes photos the PATCH drops from the recipe.
        for path in draft.removedPaths {
            PhotoCache.shared.forget(path)
        }

        var newPaths: [String] = []
        for item in draft.items {
            switch item {
            case .existing(let path):
                if !newPaths.contains(path) {
                    newPaths.append(path)
                }
            case .added(_, let data):
                let path = try await API.upload(data, area: StorageArea.recipeBucket, ownerID: recipe.id)
                PhotoCache.shared.put(data, for: path)
                if !newPaths.contains(path) {
                    newPaths.append(path)
                }
            }
        }

        if newPaths != recipe.photoPaths {
            let updated: Recipe = try await API.patch("/api/v1/recipes/\(recipe.id.uuidString.lowercased())",
                                                      body: RecipePhotosPatch(photo_paths: newPaths))
            upsertLocal(recipe: updated)
        }
    }

    // MARK: - Photos

    func photos(for recipeID: UUID) -> [String] {
        var paths: [String] = []
        if let recipe = recipe(recipeID) {
            for p in recipe.photoPaths where !paths.contains(p) {
                paths.append(p)
            }
        }
        return paths
    }

    func photos(for recipe: Recipe) -> [String] {
        photos(for: recipe.id)
    }



    func delete(recipe: Recipe) async {
        guard recipe.ownerID == userID else { return }
        do {
            // The server hides a recipe meals still point at and removes one nobody cooked.
            try await API.delete("/api/v1/recipes/\(recipe.id.uuidString.lowercased())")
            if (mealsByRecipe[recipe.id] ?? []).isEmpty {
                recipes.removeAll { $0.id == recipe.id }
            } else if let index = recipes.firstIndex(where: { $0.id == recipe.id }) {
                recipes[index].isDeleted = true
            }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }
}
