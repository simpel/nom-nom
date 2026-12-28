import Foundation

/// "Remind {name}" on the unrated rater sheet: one nudge a day per invite, through
/// `POST /api/v1/meal-invites/:id/remind`, which files a fresh `rating_request` notification (and so
/// a push, unless the invitee has push off).
extension FoodStore {

    /// Where asking someone to rate a meal stands.
    enum RatingAskStatus: Equatable {
        /// Nobody has asked them yet.
        case notAsked
        /// Asked (or last reminded) at `since`; a reminder is allowed now.
        case canRemind(since: Date)
        /// Asked or reminded at `since`; the next reminder opens at `next`.
        case waiting(since: Date, next: Date, reminded: Bool)
    }

    /// The pending invite asking `profileID` to rate `mealID`, if any.
    func pendingInvite(for profileID: UUID, onMeal mealID: UUID) -> MealInvite? {
        invites(forMeal: mealID).first { $0.inviteeID == profileID && $0.status == .pending }
    }

    func ratingAskStatus(for profileID: UUID, onMeal mealID: UUID, now: Date = .now) -> RatingAskStatus {
        guard let invite = pendingInvite(for: profileID, onMeal: mealID) else { return .notAsked }
        if invite.canRemind(at: now) { return .canRemind(since: invite.lastNudgedAt) }
        return .waiting(since: invite.lastNudgedAt, next: invite.nextReminderAt, reminded: invite.remindedAt != nil)
    }

    /// Everyone on `meal` the viewer could nudge: other members with an account who
    /// haven't rated. Household eaters have no inbox, so they never appear.
    func remindableRaters(forMeal meal: Meal) -> [MealRater] {
        raters(forMeal: meal).filter { $0.rating == nil && !$0.isViewer && $0.profile != nil }
    }

    /// Whether anyone on `meal` can be asked or reminded right now.
    func canRemindAnyone(forMeal meal: Meal) -> Bool {
        remindableRaters(forMeal: meal).contains { $0.profile.map { canNudgeToRate($0, onMeal: meal.id) } ?? false }
    }

    /// Whether `profile` can be asked or reminded right now (not inside the one-a-day wait).
    func canNudgeToRate(_ profile: Profile, onMeal mealID: UUID) -> Bool {
        if case .waiting = ratingAskStatus(for: profile.id, onMeal: mealID) { return false }
        return true
    }

    /// Asks `profile` to rate, or reminds them when they were already asked. False (with
    /// `errorMessage` set) when it fails or the one-a-day wait isn't over.
    func nudgeToRate(_ profile: Profile, onMeal mealID: UUID) async -> Bool {
        switch ratingAskStatus(for: profile.id, onMeal: mealID) {
        case .notAsked:
            return await askToRate(member: profile, forMeal: mealID)
        case .canRemind:
            guard let invite = pendingInvite(for: profile.id, onMeal: mealID) else { return false }
            return await remindToRate(invite: invite)
        case .waiting:
            errorMessage = "You can send one reminder a day."
            return false
        }
    }

    /// Sends one reminder. Returns false (with `errorMessage` set) when it can't.
    func remindToRate(invite: MealInvite) async -> Bool {
        do {
            let updated: MealInvite = try await API.post(
                "/api/v1/meal-invites/\(invite.id.uuidString.lowercased())/remind", body: API.Empty()
            )
            if let index = invites.firstIndex(where: { $0.id == updated.id }) {
                invites[index] = updated
            } else {
                invites.append(updated)
            }
            reindex()
            errorMessage = nil
            return true
        } catch let error as APIError where error.status == 429 {
            errorMessage = "You can send one reminder a day."
            return false
        } catch {
            errorMessage = Self.describe(error)
            return false
        }
    }
}
