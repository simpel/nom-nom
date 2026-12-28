import Foundation
import UIKit

#if DEBUG
/// A plausible few months of history, so the suggestion tab has something to chew
/// on in the simulator.
///
/// Writes to whichever API the build points at (the local stack, in a debug
/// build), one row per call: the API has no bulk inserts, and a debug seed can
/// afford a few dozen round trips. Goes straight to the routes rather than through
/// `FoodStore.save`, which would also draw AI photos and touch local state per meal.
///
/// Safe to run twice: existing household members are reused and recipes already
/// present are skipped, so it tops up rather than duplicating.
enum SampleData {

    // name, cuisine, days-ago each time it was served, verdict per kid
    private static let plan: [(String, String?, [Int], [[Reaction]])] = [
        ("Tacos", "mexican", [5, 12, 19, 33], [[.amazing, .amazing], [.amazing, .good], [.amazing, .amazing], [.amazing, .amazing]]),
        ("Pancakes", "nordic", [9, 30, 61], [[.amazing, .amazing], [.amazing, .amazing], [.good, .amazing]]),
        ("Fish gratin", "nordic", [21, 74], [[.bad, .good], [.bad, .bad]]),
        ("Meatballs and mash", "nordic", [3, 17, 40, 58], [[.amazing, .good], [.good, .good], [.amazing, .good], [.amazing, .amazing]]),
        ("Pasta bolognese", "italian", [7, 24, 44], [[.good, .amazing], [.amazing, .amazing], [.good, .amazing]]),
        ("Chickpea curry", "indian", [48], [[.good, .bad]]),
        ("Pea soup", "nordic", [90], [[.bad, .good]]),
        ("Homemade pizza", "italian", [14, 52], [[.amazing, .amazing], [.amazing, .amazing]]),
        ("Salmon and potatoes", "nordic", [28], [[.good, .good]]),
        ("Chicken wok", "asian", [], [])
    ]

    @MainActor
    static func populate(_ store: FoodStore) async {
        do {
            let kids = try await ensureKids(store)
            try await seedRecipes(store, kids: kids)
            await store.load()
        } catch {
            store.errorMessage = FoodStore.describe(error)
        }
    }

    @MainActor
    private static func ensureKids(_ store: FoodStore) async throws -> [Eater] {
        let existing = store.myEaters.sorted { $0.sortIndex < $1.sortIndex }
        if existing.count >= 2 { return existing }

        let wanted = [("Elsa", 0), ("Vidar", 1)]
            .filter { candidate in
                !existing.contains { $0.name.caseInsensitiveCompare(candidate.0) == .orderedSame }
            }
            .map { NewEater(owner_id: store.userID, name: $0.0, sort_index: $0.1) }

        guard !wanted.isEmpty else { return existing }

        var created: [Eater] = []
        for eater in wanted {
            created.append(try await API.post("/api/v1/eaters", body: eater))
        }
        return (existing + created).sorted { $0.sortIndex < $1.sortIndex }
    }

    @MainActor
    private static func seedRecipes(_ store: FoodStore, kids: [Eater]) async throws {
        let known = Set(store.myRecipes.map(\.normalizedName))
        let todo = plan.filter { !known.contains($0.0.normalizedForMatching) }
        guard !todo.isEmpty else { return }

        var recipes: [Recipe] = []
        var meals: [Meal] = []
        for (name, cuisine, daysAgoList, verdicts) in todo {
            let recipe: Recipe = try await API.post("/api/v1/recipes",
                                                    body: NewRecipe(ownerID: store.userID, name: name, cuisine: cuisine))
            recipes.append(recipe)
            for (index, daysAgo) in daysAgoList.enumerated() {
                let day = Calendar.current.date(byAdding: .day, value: -daysAgo, to: .now) ?? .now
                let meal: Meal = try await API.post("/api/v1/meals",
                                                    body: NewMeal(recipeID: recipe.id, createdBy: store.userID,
                                                                  eatenOn: day, notes: ""))
                meals.append(meal)
                // Only the cook's own verdict: nobody rates for anybody else.
                if index < verdicts.count, let reaction = verdicts[index].first {
                    try await API.call("PUT", "/api/v1/ratings",
                                       body: NewRating(mealID: meal.id, raterID: store.userID, reaction: reaction))
                }
            }
        }

        try await attachPhotos(to: meals, recipes: recipes)
    }

    /// Gives the most recent serving of each recipe a drawn-on-the-spot photo.
    ///
    /// Worth doing rather than leaving the placeholders: it's the only thing in the
    /// seed that exercises the storage path end to end — upload under
    /// `meal-photos/<meal_id>/…`, the check that the meal is the caller's, and
    /// the signed download — and it's the thumbnail the list and the calendar
    /// actually reach for.
    @MainActor
    private static func attachPhotos(to meals: [Meal], recipes: [Recipe]) async throws {
        let newestPerRecipe = Dictionary(grouping: meals, by: \.recipeID)
            .compactMapValues { $0.max { $0.eatenOn < $1.eatenOn } }

        for (recipeID, meal) in newestPerRecipe {
            guard let recipe = recipes.first(where: { $0.id == recipeID }),
                  let data = card(for: recipe.name) else { continue }
            let path = try await API.upload(data, area: StorageArea.photoBucket, ownerID: meal.id)
            try await API.call("PATCH", "/api/v1/meals/\(meal.id.uuidString.lowercased())",
                               body: MealPhotosPatch(photoPaths: [path]))
            PhotoCache.shared.put(data, for: path)
        }
    }

    /// A flat colour card with the recipe's initials, standing in for a photo. The
    /// hue is derived from the name so the same recipe keeps the same colour.
    private static func card(for name: String) -> Data? {
        let size = CGSize(width: 800, height: 800)
        let hue = Double(abs(name.normalizedForMatching.hashValue) % 360) / 360
        let background = UIColor(hue: hue, saturation: 0.45, brightness: 0.72, alpha: 1)
        let initials = name
            .split(separator: " ")
            .prefix(2)
            .compactMap { $0.first }
            .map(String.init)
            .joined()
            .uppercased()

        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            background.setFill()
            context.fill(CGRect(origin: .zero, size: size))

            let attributes: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 300, weight: .bold),
                .foregroundColor: UIColor.white.withAlphaComponent(0.85)
            ]
            let text = initials as NSString
            let bounds = text.size(withAttributes: attributes)
            text.draw(at: CGPoint(x: (size.width - bounds.width) / 2,
                                  y: (size.height - bounds.height) / 2),
                      withAttributes: attributes)
        }
        return PhotoTools.prepare(image)
    }
}
#endif
