import Foundation

extension FoodStore {

    // MARK: - Category Management (the server generates and cleans up photos)

    private struct CategoryNameBody: Encodable {
        let name: String
    }

    private struct RecipeCuisinePatch: Encodable {
        let cuisine: String?
    }

    /// Creates a category (`POST /api/v1/categories`), or returns the one with the
    /// same slug. The server queues its photo.
    @discardableResult
    func createCategory(name: String) async throws -> CategoryRecord {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw NSError(domain: "NomNom", code: 400, userInfo: [NSLocalizedDescriptionKey: "Category name cannot be empty"])
        }

        let slug = Self.categorySlug(trimmed)
        if let existing = categories.first(where: { $0.slug.lowercased() == slug }) {
            return existing
        }

        let inserted: CategoryRecord = try await API.post("/api/v1/categories", body: CategoryNameBody(name: trimmed))
        if !categories.contains(where: { $0.id == inserted.id }) {
            categories.append(inserted)
        }
        return inserted
    }

    /// Renames a category (`PATCH /api/v1/categories/:id`). A new slug drops the old
    /// photo and queues a new one on the server.
    func updateCategory(id: UUID, newName: String) async throws {
        guard let index = categories.firstIndex(where: { $0.id == id }) else { return }
        let oldCategory = categories[index]
        let trimmed = newName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        let slugChanged = oldCategory.slug != Self.categorySlug(trimmed)

        // If slug changed, clear local cache for the old path
        if slugChanged, let oldPath = oldCategory.photoPath {
            PhotoCache.shared.forget(oldPath)
            categoryPhotoPaths.removeValue(forKey: oldCategory.slug.lowercased())
        }

        let updated: CategoryRecord = try await API.patch(
            "/api/v1/categories/\(id.uuidString.lowercased())",
            body: CategoryNameBody(name: trimmed)
        )
        if let index = categories.firstIndex(where: { $0.id == id }) {
            categories[index] = updated
        }

        // Update any recipes that were using the old category name or slug
        if slugChanged {
            for recipe in recipes where recipe.ownerID == userID && (recipe.cuisine?.lowercased() == oldCategory.slug.lowercased() || recipe.cuisine == oldCategory.name) {
                if let updatedRecipe: Recipe = try? await API.patch(
                    "/api/v1/recipes/\(recipe.id.uuidString.lowercased())",
                    body: RecipeCuisinePatch(cuisine: trimmed)
                ) {
                    upsertLocal(recipe: updatedRecipe)
                }
            }
        }
    }

    /// Deletes a category (`DELETE /api/v1/categories/:id`, admins only). The server
    /// removes its photo.
    func deleteCategory(id: UUID) async throws {
        guard let category = categories.first(where: { $0.id == id }) else { return }

        try await API.delete("/api/v1/categories/\(id.uuidString.lowercased())")

        if let path = category.photoPath {
            PhotoCache.shared.forget(path)
        }
        categoryPhotoPaths.removeValue(forKey: category.slug.lowercased())
        categories.removeAll { $0.id == id }
    }

    private static func categorySlug(_ name: String) -> String {
        name.lowercased()
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .filter { !$0.isEmpty }
            .joined(separator: "-")
    }
}
