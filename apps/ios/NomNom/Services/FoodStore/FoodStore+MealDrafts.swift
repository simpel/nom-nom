import Foundation

/// The values the meal editor works on: the meal, its photos and its recipe.
extension FoodStore {
    struct PhotosDraft: Equatable {
        static let maxCount: Int = 5

        enum Item: Equatable, Identifiable {
            case existing(path: String)
            case added(id: UUID, data: Data)

            var id: String {
                switch self {
                case .existing(let path): return "existing:\(path)"
                case .added(let id, _): return "added:\(id.uuidString)"
                }
            }
        }

        var items: [Item] = []
        var removedPaths: [String] = []

        init(items: [Item] = [], removedPaths: [String] = []) {
            var uniqueItems: [Item] = []
            var seenPaths = Set<String>()
            var seenData = Set<Data>()
            for item in items {
                switch item {
                case .existing(let path):
                    if !seenPaths.contains(path) {
                        seenPaths.insert(path)
                        uniqueItems.append(item)
                    }
                case .added(_, let data):
                    if !seenData.contains(data) {
                        seenData.insert(data)
                        uniqueItems.append(item)
                    }
                }
                if uniqueItems.count == Self.maxCount { break }
            }
            self.items = uniqueItems
            self.removedPaths = removedPaths
        }

        init(existingPaths: [String] = [], addedData: [Data] = [], removedPaths: [String] = []) {
            var uniqueItems: [Item] = []
            var seenPaths = Set<String>()
            for path in existingPaths where !seenPaths.contains(path) {
                seenPaths.insert(path)
                uniqueItems.append(.existing(path: path))
                if uniqueItems.count == Self.maxCount { break }
            }
            var seenData = Set<Data>()
            for data in addedData where !seenData.contains(data) {
                seenData.insert(data)
                uniqueItems.append(.added(id: UUID(), data: data))
                if uniqueItems.count == Self.maxCount { break }
            }
            self.items = uniqueItems
            self.removedPaths = removedPaths
        }

        var existingPaths: [String] {
            get {
                items.compactMap {
                    if case .existing(let path) = $0 { return path }
                    return nil
                }
            }
            set {
                let added = items.filter { if case .added = $0 { return true } else { return false } }
                var seen = Set<String>()
                let uniqueNew = newValue.filter { seen.insert($0).inserted }
                items = uniqueNew.map { .existing(path: $0) } + added
            }
        }

        var addedData: [Data] {
            get {
                items.compactMap {
                    if case .added(_, let data) = $0 { return data }
                    return nil
                }
            }
            set {
                let existing = items.filter { if case .existing = $0 { return true } else { return false } }
                var newItems = existing
                var seen = Set<Data>()
                for data in newValue where seen.insert(data).inserted {
                    newItems.append(.added(id: UUID(), data: data))
                    if newItems.count == Self.maxCount { break }
                }
                items = newItems
            }
        }

        var isEmpty: Bool {
            items.isEmpty
        }

        var count: Int {
            items.count
        }

        func contains(data: Data) -> Bool {
            items.contains { item in
                if case .added(_, let existingData) = item {
                    return existingData == data
                }
                return false
            }
        }

        mutating func move(from source: IndexSet, to destination: Int) {
            items.move(fromOffsets: source, toOffset: destination)
        }

        mutating func swap(_ i: Int, _ j: Int) {
            guard items.indices.contains(i), items.indices.contains(j) else { return }
            items.swapAt(i, j)
        }

        mutating func append(_ data: Data) {
            guard items.count < Self.maxCount else { return }
            guard !contains(data: data) else { return }
            items.append(.added(id: UUID(), data: data))
        }

        mutating func remove(at index: Int) {
            guard items.indices.contains(index) else { return }
            let removed = items.remove(at: index)
            if case .existing(let path) = removed {
                removedPaths.append(path)
            }
        }
    }

    struct RecipeDraft: Equatable {
        static let maxCount: Int = 5

        var ingredientGroups: [IngredientGroup] = []
        var instructions: [String] = []
        var existingPhotoPaths: [String] = []
        var addedPhotoData: [Data] = []
        var removedPhotoPaths: [String] = []
        var effort: EffortLevel? = nil
        var cuisine: String? = nil
        var cuisineID: UUID? = nil
        var cookingMethodID: UUID? = nil
        var recipeKindID: UUID? = nil
        var serves: Int? = nil
        var isPublic: Bool = true

        var totalPhotosCount: Int {
            existingPhotoPaths.count + addedPhotoData.count
        }

        var canAddPhoto: Bool {
            totalPhotosCount < Self.maxCount
        }

        mutating func addPhotoData(_ data: Data) {
            guard canAddPhoto else { return }
            guard !addedPhotoData.contains(data) else { return }
            addedPhotoData.append(data)
        }

        mutating func removePhoto(at index: Int) {
            let storedCount = existingPhotoPaths.count
            if index < storedCount {
                let path = existingPhotoPaths.remove(at: index)
                removedPhotoPaths.append(path)
            } else if addedPhotoData.indices.contains(index - storedCount) {
                addedPhotoData.remove(at: index - storedCount)
            }
        }

        var hasContent: Bool {
            if effort != nil || cuisine != nil || serves != nil || !isPublic || recipeKindID != nil || cookingMethodID != nil { return true }
            let hasIngredients = ingredientGroups.allIngredients.contains { !$0.isEmpty }
            let hasInstructions = instructions.contains { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            return hasIngredients || hasInstructions || totalPhotosCount > 0
        }
    }

    struct MealDraft: Equatable {
        var mealID: UUID?
        var recipeName: String
        /// Optional name for this serving; blank means the recipe's name is used.
        var mealTitle: String = ""
        var linkedRecipeID: UUID?
        var eatenOn: Date
        var notes: String
        var photos: PhotosDraft = PhotosDraft()
        var effort: EffortLevel? = nil
        var repeatDesire: RotationGoal? = nil
        var servedParties: Set<UUID>? = nil
        var recipe: RecipeDraft? = nil
    }
}
