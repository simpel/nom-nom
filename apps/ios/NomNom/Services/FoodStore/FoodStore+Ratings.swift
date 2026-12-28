import Foundation

extension FoodStore {

    /// Whether the viewer was at the table and may rate this meal: the cook, anyone
    /// asked to rate it, or a member of a party it was served to. Mirrors
    /// `can_rate_meal` (RLS). Following a public party lets you read a meal, not rate it.
    func canRate(meal: Meal) -> Bool {
        meal.createdBy == userID
            || invites(forMeal: meal.id).contains { $0.inviteeID == userID }
            || parties(forMeal: meal.id).contains { isMember(of: $0.id) }
    }

    /// Saves the viewer's own rating with everything they said about the meal. Only
    /// ever writes the viewer's row: nobody rates for anybody else.
    @discardableResult
    func saveMyRating(mealID: UUID, answers: RatingAnswers) async -> Bool {
        guard let reaction = answers.reaction else { return false }
        do {
            // One call creates or replaces the row and accepts the viewer's invite.
            let saved: SavedRating = try await API.put(
                "/api/v1/ratings",
                body: NewRating(mealID: mealID, raterID: userID, reaction: reaction, answers: answers)
            )
            upsertLocal(rating: saved.rating)
            if let invite = saved.invite, let index = invites.firstIndex(where: { $0.id == invite.id }) {
                invites[index] = invite
            }
            reindex()
            errorMessage = nil
            return true
        } catch {
            Self.log.error("Failed to save rating: \(error.localizedDescription, privacy: .public)")
            errorMessage = Self.describe(error)
            return false
        }
    }

    /// `PUT /api/v1/ratings`: the saved row and the invite it accepted, if any.
    private struct SavedRating: Decodable {
        let rating: MealRating
        let invite: MealInvite?
    }

    func myRating(forMeal mealID: UUID) -> Reaction? {
        ratings(forMeal: mealID).first { $0.raterID == userID }?.reaction
    }

    func ratings(for rater: RaterRef) -> [MealRating] {
        ratings.filter { rating in
            switch rater {
            case .eater(let id):
                return rating.eaterID == id
            case .account(let id):
                return rating.raterID == id
            }
        }
    }

    func rating(for rater: RaterRef, on mealID: UUID) -> MealRating? {
        ratings(forMeal: mealID).first { rating in
            switch rater {
            case .eater(let id):
                return rating.eaterID == id
            case .account(let id):
                return rating.raterID == id
            }
        }
    }

    /// Average taste reaction for a single meal based on all eaters' verdicts.
    func averageReaction(forMeal mealID: UUID) -> Reaction? {
        averageScore(forMeal: mealID).map(Reaction.init(score:))
    }

    /// Average rotation goal for a meal, falling back to recipe average if not explicitly set.
    func averageRotation(forMeal mealID: UUID) -> RotationGoal? {
        if let meal = meal(mealID), let repeatDesire = meal.repeatDesire {
            return repeatDesire
        }
        guard let meal = meal(mealID) else { return nil }
        return averageRotation(forRecipe: meal.recipeID)
    }

    /// Average rotation goal across all historical servings of a recipe.
    func averageRotation(forRecipe recipeID: UUID) -> RotationGoal? {
        let goals = servings(of: recipeID).compactMap(\.repeatDesire)
        guard !goals.isEmpty else { return nil }
        let avg = Double(goals.map(\.rawValue).reduce(0, +)) / Double(goals.count)
        let rounded = Int(avg.rounded())
        return RotationGoal(rawValue: min(2, max(0, rounded)))
    }

    /// Average score across all historical servings of a recipe (0.0 to 1.0).
    func averageScore(forRecipe recipeID: UUID) -> Double? {
        let recipeMeals = servings(of: recipeID)
        let scores = recipeMeals.compactMap { averageScore(forMeal: $0.id) }
        guard !scores.isEmpty else { return nil }
        return scores.reduce(0, +) / Double(scores.count)
    }

    /// Average taste reaction across all historical servings of a recipe.
    func averageReaction(forRecipe recipeID: UUID) -> Reaction? {
        averageScore(forRecipe: recipeID).map(Reaction.init(score:))
    }

    /// Saves the chef's review and adjustments: actual cooking time/duration and chef cooking notes.
    func saveChefDetails(
        mealID: UUID,
        effort: EffortLevel?,
        notes: String
    ) async -> Bool {
        guard let currentMeal = meal(mealID) else { return false }
        do {
            struct ChefDetailsPatch: Encodable {
                let effort: Int?
                let notes: String
            }
            let patch = ChefDetailsPatch(effort: effort?.rawValue, notes: notes)
            let updatedMeal: Meal = try await API.patch("/api/v1/meals/\(mealID.uuidString.lowercased())", body: patch)
            upsertLocal(meal: updatedMeal)

            // Sync effort to recipe if the recipe doesn't have one and user is the cook
            if let effort, let recipe = recipe(currentMeal.recipeID), recipe.effort == nil, currentMeal.createdBy == userID {
                struct RecipeEffortPatch: Encodable {
                    let effort: Int?
                }
                let updatedRecipe: Recipe = try await API.patch("/api/v1/recipes/\(recipe.id.uuidString.lowercased())",
                                                                body: RecipeEffortPatch(effort: effort.rawValue))
                upsertLocal(recipe: updatedRecipe)
            }

            reindex()
            errorMessage = nil
            return true
        } catch {
            Self.log.error("Failed to save chef details: \(error.localizedDescription, privacy: .public)")
            errorMessage = Self.describe(error)
            return false
        }
    }
}
