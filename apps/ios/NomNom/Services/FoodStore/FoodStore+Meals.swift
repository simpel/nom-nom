import Foundation

extension FoodStore {

    /// Fetches a single meal (plus its recipe, ratings and invites) directly by
    /// ID when it isn't in the local cache — e.g. a "rate this meal" push or
    /// email deep link tapped after the last full `load()`, most commonly
    /// right after `askToRate`/`invite(email:toMeal:)` just made this meal
    /// visible to the recipient for the first time.
    func fetchMealIfMissing(_ id: UUID) async {
        guard mealByID[id] == nil else { return }
        do {
            let fetched: MealBundle = try await API.get("/api/v1/meals/\(id.uuidString.lowercased())")
            meals.append(fetched.meal)
            if let recipe = fetched.recipe, recipeByID[recipe.id] == nil {
                recipes.append(recipe)
            }
            for rating in fetched.ratings where !ratings.contains(where: { $0.id == rating.id }) {
                ratings.append(rating)
            }
            for invite in fetched.invites where !invites.contains(where: { $0.id == invite.id }) {
                invites.append(invite)
            }
            for row in fetched.mealParties where !mealParties.contains(where: { $0.id == row.id }) {
                mealParties.append(row)
            }
            for profile in fetched.profiles { profiles[profile.id] = profile }
            reindex()
            errorMessage = nil
        } catch {
            Self.log.error("fetchMealIfMissing failed for \(id): \(error.localizedDescription)")
        }
    }

    /// `GET /api/v1/meals/:id`: the meal and what the app shows beside it.
    private struct MealBundle: Decodable {
        let meal: Meal
        let recipe: Recipe?
        let ratings: [MealRating]
        let invites: [MealInvite]
        let mealParties: [MealParty]
        let profiles: [Profile]

        enum CodingKeys: String, CodingKey {
            case meal, recipe, ratings, invites, profiles
            case mealParties = "meal_parties"
        }
    }

    @discardableResult
    func save(_ draft: MealDraft) async -> Bool {
        do {
            let recipe: Recipe
            if let linked = draft.linkedRecipeID,
               let existing = recipeByID[linked],
               existing.ownerID == userID,
               existing.normalizedName == draft.recipeName.normalizedForMatching {
                recipe = existing
            } else {
                recipe = try await findOrCreateRecipe(named: draft.recipeName)
            }

            if let recipeDraft = draft.recipe, recipe.ownerID == userID {
                try await applyRecipe(recipeDraft, to: recipe)
            }

            let meal: Meal
            if let id = draft.mealID {
                meal = try await API.patch(
                    "/api/v1/meals/\(id.uuidString.lowercased())",
                    body: MealPatch(recipeID: recipe.id, title: draft.mealTitle.nilIfBlank, eatenOn: draft.eatenOn,
                                    notes: draft.notes, effort: draft.effort, repeatDesire: draft.repeatDesire)
                )
            } else {
                meal = try await API.post("/api/v1/meals", body: NewMeal(recipeID: recipe.id,
                                                                         title: draft.mealTitle.nilIfBlank,
                                                                         createdBy: userID,
                                                                         eatenOn: draft.eatenOn,
                                                                         notes: draft.notes,
                                                                         effort: draft.effort,
                                                                         repeatDesire: draft.repeatDesire))
            }
            upsertLocal(meal: meal)

            try await applyPhotos(draft.photos, to: meal)
            // A new meal logged without a photo gets an AI one (the plate laid for eating), for Pro only.
            if draft.mealID == nil, EntitlementStore.shared.hasProAccess, self.meal(meal.id)?.photoPaths.isEmpty ?? meal.photoPaths.isEmpty {
                Task { try? await generateMealImage(for: meal, recipe: recipe) }
            }
            if let servedParties = draft.servedParties {
                try await applyMealParties(servedParties, to: meal.id)
            }

            reindex()
            errorMessage = nil
            return true
        } catch {
            Self.log.error("Failed to save meal: \(error.localizedDescription, privacy: .public) - \(error)")
            errorMessage = Self.describe(error)
            return false
        }
    }

    /// Sets the parties a meal was served to in one call; the server adds and
    /// removes rows and answers with the meal's rows.
    func applyMealParties(_ partyIDs: Set<UUID>, to mealID: UUID) async throws {
        let current = Set((mealPartiesByMeal[mealID] ?? []).map(\.partyID))
        guard current != partyIDs else { return }
        let rows: [MealParty] = try await API.put(
            "/api/v1/meals/\(mealID.uuidString.lowercased())/parties",
            body: ["party_ids": partyIDs.map { $0.uuidString.lowercased() }]
        )
        mealParties.removeAll { $0.mealID == mealID }
        mealParties.append(contentsOf: rows)
    }

    /// Uploads the added photos under `meal-photos/<meal>/` and stores the new
    /// order on the meal. The server deletes the keys the meal no longer lists.
    func applyPhotos(_ draft: PhotosDraft, to meal: Meal) async throws {
        var newPaths: [String] = []
        for item in draft.items {
            switch item {
            case .existing(let path):
                if !newPaths.contains(path) {
                    newPaths.append(path)
                }
            case .added(_, let data):
                let path = try await API.upload(data, area: StorageArea.photoBucket, ownerID: meal.id)
                PhotoCache.shared.put(data, for: path)
                if !newPaths.contains(path) {
                    newPaths.append(path)
                }
            }
        }

        if newPaths != meal.photoPaths {
            let updated: Meal = try await API.patch("/api/v1/meals/\(meal.id.uuidString.lowercased())",
                                                    body: MealPhotosPatch(photoPaths: newPaths))
            upsertLocal(meal: updated)
        }
        // Removed photos that were never on the row (or a row the patch left as is).
        let orphaned = draft.removedPaths.filter { !newPaths.contains($0) }
        for path in orphaned { await deleteObject(path) }
    }

    func deleteObject(_ path: String) async {
        PhotoCache.shared.forget(path)
        do {
            try await API.deleteFiles([path])
        } catch {
            Self.log.error("could not remove \(path, privacy: .public): \(error.localizedDescription, privacy: .public)")
        }
    }

    /// Deletes the meal; the server removes its ratings, invites, party rows and photos.
    func delete(meal: Meal) async {
        do {
            try await API.delete("/api/v1/meals/\(meal.id.uuidString.lowercased())")
            for path in meal.photoPaths { PhotoCache.shared.forget(path) }
            meals.removeAll { $0.id == meal.id }
            ratings.removeAll { $0.mealID == meal.id }
            invites.removeAll { $0.mealID == meal.id }
            mealParties.removeAll { $0.mealID == meal.id }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }
}
