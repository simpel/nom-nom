import Foundation

extension FoodStore {

    func addEater(name: String) async {
        let trimmed = name.trimmedName
        guard !trimmed.isEmpty else { return }
        do {
            let created: Eater = try await API.post("/api/v1/eaters",
                                                    body: NewEater(owner_id: userID,
                                                                   name: trimmed,
                                                                   sort_index: (myEaters.map(\.sortIndex).max() ?? -1) + 1))
            eaters.append(created)
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func update(eater: Eater) async {
        do {
            let updated: Eater = try await API.patch("/api/v1/eaters/\(eater.id.uuidString.lowercased())",
                                                     body: EaterPatch(name: eater.name.trimmedName,
                                                                      is_active: eater.isActive,
                                                                      sort_index: eater.sortIndex))
            if let index = eaters.firstIndex(where: { $0.id == updated.id }) {
                eaters[index] = updated
            }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func delete(eater: Eater) async {
        var deactivated = eater
        deactivated.isActive = false
        await update(eater: deactivated)
    }

    /// Sets the order of the viewer's eaters in one call (sort_index 0, 1, 2…).
    func reorderEaters(_ ordered: [Eater]) async {
        guard ordered.enumerated().contains(where: { $0.element.sortIndex != $0.offset }) else { return }
        do {
            let updated: [Eater] = try await API.put(
                "/api/v1/eaters/order", body: ["ids": ordered.map { $0.id.uuidString.lowercased() }]
            )
            for eater in updated {
                if let index = eaters.firstIndex(where: { $0.id == eater.id }) { eaters[index] = eater }
            }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }
}
