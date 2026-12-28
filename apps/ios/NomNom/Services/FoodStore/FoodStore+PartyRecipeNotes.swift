import Foundation

/// One note per party per recipe (`party_recipe_notes`): what a table has
/// learned about a recipe. Written from the meal score sheet's tips, shown and edited on
/// the recipe.
extension FoodStore {

    private struct NoteBody: Encodable {
        let body: String
    }

    func partyRecipeNote(recipeID: UUID, partyID: UUID) -> PartyRecipeNote? {
        partyRecipeNotes.first { $0.recipeID == recipeID && $0.partyID == partyID }
    }

    /// Every party's note on this recipe the user can read (RLS keeps it to their parties).
    func loadPartyRecipeNotes(recipeID: UUID) async {
        do {
            let notes: [PartyRecipeNote] = try await API.get(
                "/api/v1/parties/recipe-notes", query: ["recipe_id": recipeID.uuidString.lowercased()]
            )
            partyRecipeNotes.removeAll { $0.recipeID == recipeID }
            partyRecipeNotes.append(contentsOf: notes)
        } catch {
            Self.log.error("party_recipe_notes load failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    /// Replaces the party's note on this recipe; an empty body deletes it.
    @discardableResult
    func saveNote(_ body: String, recipeID: UUID, partyID: UUID) async -> Bool {
        let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            if trimmed.isEmpty {
                try await API.delete("/api/v1/parties/\(partyID)/recipe-notes/\(recipeID)")
                partyRecipeNotes.removeAll { $0.recipeID == recipeID && $0.partyID == partyID }
            } else {
                let saved: PartyRecipeNote = try await API.put(
                    "/api/v1/parties/\(partyID)/recipe-notes/\(recipeID)", body: NoteBody(body: trimmed)
                )
                partyRecipeNotes.removeAll { $0.recipeID == recipeID && $0.partyID == partyID }
                partyRecipeNotes.append(saved)
            }
            errorMessage = nil
            return true
        } catch {
            errorMessage = Self.describe(error)
            return false
        }
    }

    /// Adds the tips to the party's note on this recipe, one per line, skipping lines it
    /// already has. Creates the note when there is none.
    @discardableResult
    func appendTips(_ tips: RecipeTweaks, toRecipe recipeID: UUID, party partyID: UUID) async -> Bool {
        let existing = partyRecipeNote(recipeID: recipeID, partyID: partyID)?.body ?? ""
        let have = Set(existing.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) })
        let added = tips.noteLines.filter { !have.contains($0) }
        guard !added.isEmpty else { return true }
        let body = ([existing].filter { !$0.isEmpty } + added).joined(separator: "\n")
        return await saveNote(body, recipeID: recipeID, partyID: partyID)
    }
}
