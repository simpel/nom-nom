import Foundation

/// `GET /api/v1/bootstrap`: every list `load()` needs in one answer, plus the
/// profiles those rows mention.
private struct Bootstrap: Decodable {
    let recipes: [Recipe]
    let meals: [Meal]
    let eaters: [Eater]
    let ratings: [MealRating]
    let invites: [MealInvite]
    let notifications: [AppNotification]
    let parties: [Party]
    let partyMembers: [PartyMember]
    let partyInvites: [PartyInvite]
    let partyFollowers: [PartyFollower]
    let mealParties: [MealParty]
    let recipeFavorites: [RecipeFavorite]
    let categories: [CategoryRecord]
    let taxonomyTerms: [TaxonomyTermRecord]
    let ratingTags: [RatingTagOption]
    let profiles: [Profile]

    enum CodingKeys: String, CodingKey {
        case recipes, meals, eaters, ratings, invites, notifications, parties, categories, profiles
        case partyMembers = "party_members"
        case partyInvites = "party_invites"
        case partyFollowers = "party_followers"
        case mealParties = "meal_parties"
        case recipeFavorites = "recipe_favorites"
        case taxonomyTerms = "taxonomy_terms"
        case ratingTags = "rating_tags"
    }
}

extension FoodStore {

    func loadIfNeeded() async {
        guard !hasLoaded, !isLoading else { return }
        await load()
    }

    func load() async {
        isLoading = true
        defer {
            isLoading = false
            hasLoaded = true
        }

        do {
            let boot: Bootstrap = try await API.get("/api/v1/bootstrap")

            self.recipes = boot.recipes
            self.meals = boot.meals
            self.eaters = boot.eaters
            self.ratings = boot.ratings
            self.invites = boot.invites
            var rawInbox = boot.notifications
            rawInbox.sort { $0.createdAt > $1.createdAt }
            var uniqueInbox: [AppNotification] = []
            var seenPartyInvites: Set<UUID> = []
            for note in rawInbox {
                if note.kind == .partyInvite, let pID = note.partyID {
                    if seenPartyInvites.contains(pID) { continue }
                    seenPartyInvites.insert(pID)
                }
                uniqueInbox.append(note)
            }
            self.notifications = uniqueInbox
            self.parties = boot.parties
            self.partyMembers = boot.partyMembers
            self.partyInvites = boot.partyInvites
            self.partyFollowers = boot.partyFollowers
            self.mealParties = boot.mealParties
            self.recipeFavorites = boot.recipeFavorites
            self.categories = boot.categories
            for cat in self.categories {
                if let photoPath = cat.photoPath {
                    self.categoryPhotoPaths[cat.slug.lowercased()] = photoPath
                }
            }
            let loadedTerms = boot.taxonomyTerms
            self.taxonomyTerms = Dictionary(uniqueKeysWithValues: loadedTerms.map { ($0.id, $0) })
            self.ratingTags = boot.ratingTags

            for profile in boot.profiles { profiles[profile.id] = profile }
            reindex()
            try await loadProfiles()
            errorMessage = nil
        } catch {
            Self.log.error("FoodStore.load failed: \(error.localizedDescription, privacy: .public) - \(error)")
            errorMessage = Self.describe(error)
        }
    }

    func loadProfiles() async throws {
        var wanted: Set<UUID> = [userID]
        wanted.formUnion(meals.compactMap(\.createdBy))
        wanted.formUnion(recipes.compactMap(\.ownerID))
        wanted.formUnion(invites.map(\.inviterID))
        wanted.formUnion(invites.compactMap(\.inviteeID))
        wanted.formUnion(ratings.compactMap(\.raterID))
        wanted.formUnion(partyMembers.map(\.userID))
        wanted.formUnion(partyInvites.map(\.inviterID))
        wanted.formUnion(partyInvites.compactMap(\.inviteeID))
        wanted.formUnion(parties.compactMap(\.createdBy))
        wanted.formUnion(partyFollowers.map(\.userID))

        let missing = wanted.subtracting(profiles.keys)
        guard !missing.isEmpty else { return }

        let fetched: [Profile] = try await API.get(
            "/api/v1/profiles",
            query: ["ids": missing.map { $0.uuidString.lowercased() }.sorted().joined(separator: ",")]
        )

        for profile in fetched { profiles[profile.id] = profile }
    }

    func reindex() {
        meals.sort { lhs, rhs in
            if lhs.eatenOn != rhs.eatenOn { return lhs.eatenOn > rhs.eatenOn }
            return lhs.createdAt > rhs.createdAt
        }
        eaters.sort { $0.sortIndex < $1.sortIndex }
        notifications.sort { $0.createdAt > $1.createdAt }
        parties.sort { $0.name.localizedStandardCompare($1.name) == .orderedAscending }

        recipeByID = Dictionary(recipes.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        eaterByID = Dictionary(eaters.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        mealByID = Dictionary(meals.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        partyByID = Dictionary(parties.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })

        mealsByRecipe = Dictionary(grouping: meals, by: \.recipeID)
        ratingsByMeal = Dictionary(grouping: ratings, by: \.mealID)
        invitesByMeal = Dictionary(grouping: invites, by: \.mealID)
        mealPartiesByMeal = Dictionary(grouping: mealParties, by: \.mealID)
        mealPartiesByParty = Dictionary(grouping: mealParties, by: \.partyID)
        partyMembersByParty = Dictionary(grouping: partyMembers, by: \.partyID)
        partyFollowersByParty = Dictionary(grouping: partyFollowers, by: \.partyID)
        favoriteRecipeIDs = Set(recipeFavorites.filter { $0.userID == userID }.map(\.recipeID))

        let myPartyIDs = self.myPartyIDs
        let saved = UserDefaults.standard.string(forKey: "selectedParty_\(userID.uuidString)")
        if let current = currentParty, !myPartyIDs.contains(current.id) {
            currentParty = nil
        } else if currentParty == nil,
                  let saved,
                  let savedID = UUID(uuidString: saved),
                  myPartyIDs.contains(savedID),
                  let savedParty = partyByID[savedID] {
            currentParty = savedParty
        }

        if currentParty == nil {
            currentParty = myParties.first
        }
    }
}
