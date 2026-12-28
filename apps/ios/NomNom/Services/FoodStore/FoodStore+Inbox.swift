import Foundation
import UIKit
import UserNotifications

extension FoodStore {

    /// Asks someone by email to rate a meal. The server links an email that
    /// already has an account, files their notification and sends the email.
    func invite(email rawEmail: String, toMeal mealID: UUID) async -> Bool {
        let email = rawEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard email.contains("@") else {
            errorMessage = "That doesn't look like an email address."
            return false
        }
        do {
            let created: MealInvite = try await API.post(
                "/api/v1/meal-invites",
                body: ["meal_id": mealID.uuidString.lowercased(), "invitee_email": email]
            )
            invites.append(created)
            reindex()
            try? await loadProfiles()
            errorMessage = nil
            return true
        } catch let error as APIError where error.status == 409 {
            errorMessage = "\(email) has already been invited to this meal."
            return false
        } catch let error as APIError where error.code == "self_invite" {
            errorMessage = "You cannot invite yourself."
            return false
        } catch {
            errorMessage = Self.describe(error)
            return false
        }
    }

    /// Asks a member to rate a meal. The server files their notification and,
    /// when they want it, the invite email.
    func askToRate(member: Profile, forMeal mealID: UUID) async -> Bool {
        guard member.id != userID else { return false }
        do {
            let created: MealInvite = try await API.post(
                "/api/v1/meal-invites",
                body: ["meal_id": mealID.uuidString.lowercased(), "invitee_id": member.id.uuidString.lowercased()]
            )
            invites.append(created)
            reindex()
            errorMessage = nil
            return true
        } catch let error as APIError where error.status == 409 {
            errorMessage = "\(member.shownName) has already been asked to rate this meal."
            return false
        } catch {
            errorMessage = Self.describe(error)
            return false
        }
    }

    func decline(invite: MealInvite) async {
        do {
            try await setInviteStatus(invite, to: .declined)
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func setInviteStatus(_ invite: MealInvite, to status: InviteStatus) async throws {
        let updated: MealInvite = try await API.patch("/api/v1/meal-invites/\(invite.id.uuidString.lowercased())",
                                                      body: InviteStatusPatch(status: status))
        if let index = invites.firstIndex(where: { $0.id == updated.id }) {
            invites[index] = updated
        }
        reindex()
    }

    func revoke(invite: MealInvite) async {
        do {
            try await API.delete("/api/v1/meal-invites/\(invite.id.uuidString.lowercased())")
            invites.removeAll { $0.id == invite.id }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func markRead(_ notification: AppNotification) async {
        guard notification.isUnread else { return }
        do {
            let updated: AppNotification = try await API.patch(
                "/api/v1/notifications/\(notification.id.uuidString.lowercased())", body: ["read": true]
            )
            if let index = notifications.firstIndex(where: { $0.id == updated.id }) {
                notifications[index] = updated
            }
            updateAppBadge()
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func markUnread(_ notification: AppNotification) async {
        guard !notification.isUnread else { return }
        do {
            let updated: AppNotification = try await API.patch(
                "/api/v1/notifications/\(notification.id.uuidString.lowercased())", body: ["read": false]
            )
            if let index = notifications.firstIndex(where: { $0.id == updated.id }) {
                notifications[index] = updated
            }
            updateAppBadge()
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func markAllRead() async {
        guard unreadCount > 0 else { return }
        do {
            try await API.post("/api/v1/notifications/read-all")
            let now = Date.now
            for index in notifications.indices where notifications[index].readAt == nil {
                notifications[index].readAt = now
            }
            updateAppBadge()
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func delete(notification: AppNotification) async {
        do {
            try await API.delete("/api/v1/notifications/\(notification.id.uuidString.lowercased())")
            notifications.removeAll { $0.id == notification.id }
            updateAppBadge()
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    private func updateAppBadge() {
        let count = unreadCount
        Task { @MainActor in
            if #available(iOS 16.0, *) {
                try? await UNUserNotificationCenter.current().setBadgeCount(count)
            } else {
                UIApplication.shared.applicationIconBadgeNumber = count
            }
        }
    }
}
