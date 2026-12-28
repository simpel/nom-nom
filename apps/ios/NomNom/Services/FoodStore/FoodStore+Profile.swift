import Foundation

extension FoodStore {

    func updateProfile(
        firstName: String,
        lastName: String,
        displayName: String? = nil,
        newPhotoData: Data? = nil,
        removePhoto: Bool = false
    ) async {
        let cleanFirst = firstName.trimmedName
        let cleanLast = lastName.trimmedName
        let cleanDisplay = (displayName ?? "\(cleanFirst) \(cleanLast)").trimmedName

        do {
            // `.keep` leaves the photo alone; the server drops a replaced or removed one.
            var photo: ProfileNamesBody.Photo = .keep

            if let newPhotoData, let prepared = PhotoTools.prepare(newPhotoData) {
                let path = try await API.upload(prepared, area: StorageArea.profileBucket, ownerID: userID)
                PhotoCache.shared.put(prepared, for: path)
                photo = .set(path)
            } else if removePhoto {
                if let oldPath = myProfile?.photoPath {
                    PhotoCache.shared.forget(oldPath)
                }
                photo = .remove
            }

            let updated: Profile = try await API.patch("/api/v1/me", body: ProfileNamesBody(
                firstName: cleanFirst,
                lastName: cleanLast,
                displayName: cleanDisplay,
                photo: photo
            ))
            profiles[updated.id] = updated
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    /// Marks onboarding as done. Idempotent: once `onboarding_completed_at` is
    /// set, later calls (e.g. re-running onboarding to edit details) are no-ops.
    func completeOnboarding() async {
        guard myProfile?.onboardingCompletedAt == nil else { return }
        do {
            let updated: Profile = try await API.patch("/api/v1/me", body: OnboardingCompletionPatch())
            profiles[updated.id] = updated
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func updateNotificationPreferences(
        mealInvite: Bool,
        mealRating: Bool,
        partyInvite: Bool,
        partyActivity: Bool,
        recipeLike: Bool,
        viaPush: Bool,
        viaEmail: Bool
    ) async {
        let patch = ProfileNotificationPatch(
            notify_meal_invite: mealInvite,
            notify_meal_rating: mealRating,
            notify_party_invite: partyInvite,
            notify_party_activity: partyActivity,
            notify_recipe_like: recipeLike,
            notify_via_push: viaPush,
            notify_via_email: viaEmail
        )

        // Optimistic update
        if var current = myProfile {
            current.notifyMealInvite = mealInvite
            current.notifyMealRating = mealRating
            current.notifyPartyInvite = partyInvite
            current.notifyPartyActivity = partyActivity
            current.notifyRecipeLike = recipeLike
            current.notifyViaPush = viaPush
            current.notifyViaEmail = viaEmail
            profiles[userID] = current
        }

        do {
            let updated: Profile = try await API.patch("/api/v1/me", body: patch)
            profiles[updated.id] = updated
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    /// The unit system recipe amounts are shown in: the person's choice, else the device's.
    var unitSystem: UnitSystem { myProfile?.unitSystem ?? .deviceDefault }

    /// Saves the choice on the profile, so it follows the person across recipes and devices.
    func setUnitSystem(_ system: UnitSystem) async {
        guard system != unitSystem || myProfile?.unitSystem == nil else { return }
        let previous = myProfile
        if var current = myProfile {
            current.unitSystem = system
            profiles[userID] = current
        }
        do {
            let updated: Profile = try await API.patch("/api/v1/me", body: UnitSystemPatch(unit_system: system.rawValue))
            profiles[updated.id] = updated
            errorMessage = nil
        } catch {
            profiles[userID] = previous
            errorMessage = Self.describe(error)
        }
    }
}

/// `PATCH /api/v1/me` for names and photo. The photo key is left out to keep the
/// current one and sent as `null` to remove it (the synthesized encoder would
/// drop a nil, so removing would do nothing).
private struct ProfileNamesBody: Encodable {
    enum Photo {
        case keep
        case set(String)
        case remove
    }

    let firstName: String
    let lastName: String
    let displayName: String
    let photo: Photo

    enum CodingKeys: String, CodingKey {
        case firstName = "first_name"
        case lastName = "last_name"
        case displayName = "display_name"
        case photoPath = "photo_path"
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(firstName, forKey: .firstName)
        try container.encode(lastName, forKey: .lastName)
        try container.encode(displayName, forKey: .displayName)
        switch photo {
        case .keep: break
        case .set(let path): try container.encode(path, forKey: .photoPath)
        case .remove: try container.encodeNil(forKey: .photoPath)
        }
    }
}
