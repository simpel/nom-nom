import Foundation
import OSLog
import UIKit

#if DEBUG
/// Exercises the store's write paths against the local stack and logs the result.
///
///     xcrun simctl launch <device> se.joelsanden.nomnom \
///         -dev-token "$(token from POST /api/auth/sign-in/email-otp)" -dev-selfcheck
///     xcrun simctl spawn <device> log stream --predicate 'subsystem == "NomNom"'
///
/// This exists because the interesting writes — inviting somebody, rating a meal
/// you were invited to, uploading and then removing a photo — are only reachable
/// by tapping, and a headless simulator has no way to tap. Every step here calls
/// the same `FoodStore` method the corresponding button calls, so what it covers is
/// the store and its round trip through `/api/v1` and photo storage. It says nothing
/// about whether the buttons are wired to those methods.
///
/// Local stack only, and compiled out of release builds.
enum DevSelfCheck {

    private static let log = Logger(subsystem: "NomNom", category: "selfcheck")

    static var isRequested: Bool {
        LaunchArgumentsParser.parse().devSelfCheck
    }

    private static var isLocalStack: Bool {
        let host = APIConfig.baseURL.host() ?? ""
        return host == "127.0.0.1" || host == "localhost" || host == "::1"
    }

    @MainActor
    static func runIfRequested(_ store: FoodStore) async {
        guard isRequested else { return }
        guard isLocalStack else {
            log.error("refusing to run against \(APIConfig.baseURL.absoluteString, privacy: .public)")
            return
        }

        var passes = 0
        var failures: [String] = []

        func check(_ name: String, _ condition: Bool, _ detail: String = "") {
            if condition {
                passes += 1
                log.info("PASS  \(name, privacy: .public)")
            } else {
                failures.append(name)
                log.error("FAIL  \(name, privacy: .public)  \(detail, privacy: .public)")
            }
        }

        log.info("--- self check start ---")

        // 1. Create a meal with a photo, the way the editor does.
        let created = await store.save(FoodStore.MealDraft(
            mealID: nil,
            recipeName: "Selfcheck Stew",
            linkedRecipeID: nil,
            eatenOn: .now,
            notes: "written by the self check",
            photos: FoodStore.PhotosDraft(addedData: [swatch()])
        ))
        check("save a new meal with a photo", created, store.errorMessage ?? "")

        guard let meal = store.myMeals.first(where: {
            store.recipe($0.recipeID)?.normalizedName == "selfcheck stew"
        }) else {
            log.error("FAIL  the saved meal is not in the store; stopping")
            return
        }

        check("the photo got a storage path", meal.photoPath != nil)
        if let path = meal.photoPath {
            PhotoCache.shared.forget(path)
            let downloaded = await PhotoCache.shared.data(for: path)
            check("the photo downloads back out of the private bucket",
                  (downloaded?.count ?? 0) > 0)
        }
        var answers = RatingAnswers()
        answers.reaction = .amazing
        answers.tags = ["bestYet"]
        answers.again = .never
        let rated = await store.saveMyRating(mealID: meal.id, answers: answers)
        check("the cook rates their own meal", rated && store.myRating(forMeal: meal.id) == .amazing,
              store.errorMessage ?? "")
        // Amazing 1.0, not again −.05, one good tag +.02: the server scores it.
        let myScore = store.ratings(forMeal: meal.id).first { $0.raterID == store.userID }?.score
        check("the server scores the rating from every answer", myScore == 0.97,
              String(describing: myScore))

        // 2. Invite by email. The server links an address that has an account,
        //    but shows the inviter no account id until the invite is accepted,
        //    so a by-email invite never reveals whether the address is signed up.
        let guestEmail = "astrid.lind@foodlog.test"
        let invited = await store.invite(email: guestEmail, toMeal: meal.id)
        check("invite by email", invited, store.errorMessage ?? "")
        let invite = store.invites(forMeal: meal.id).first
        check("the invite hides whether the address has an account", invite != nil && invite?.inviteeID == nil,
              String(describing: invite?.inviteeID))

        // 3. Change the verdict, which is the update-not-insert branch.
        answers.reaction = .bad
        let changed = await store.saveMyRating(mealID: meal.id, answers: answers)
        check("edit my own verdict", changed && store.myRating(forMeal: meal.id) == .bad, store.errorMessage ?? "")
        check("one verdict per person, not a duplicate",
              store.ratings(forMeal: meal.id).filter { $0.raterID == store.userID }.count == 1)

        // 4. Rate a meal somebody else invited me to.
        if let theirs = store.awaitingMyRating.first {
            let before = store.myRating(forMeal: theirs.id)
            var mine = RatingAnswers()
            mine.reaction = .good
            await store.saveMyRating(mealID: theirs.id, answers: mine)
            check("rate a meal I was invited to",
                  store.myRating(forMeal: theirs.id) == .good,
                  "was \(String(describing: before)); \(store.errorMessage ?? "")")
            check("the invite was marked answered",
                  store.invites(forMeal: theirs.id)
                      .first { $0.inviteeID == store.userID }?.status == .accepted)
        } else {
            log.info("SKIP  no pending invitation to rate")
        }

        // 5. Inbox.
        if store.unreadCount > 0 {
            await store.markAllRead()
            check("mark every notification read", store.unreadCount == 0, store.errorMessage ?? "")
        } else {
            log.info("SKIP  nothing unread")
        }

        // 6. Remove the photo, then the meal.
        let oldPath = meal.photoPath
        let cleared = await store.save(FoodStore.MealDraft(
            mealID: meal.id,
            recipeName: "Selfcheck Stew",
            linkedRecipeID: meal.recipeID,
            eatenOn: meal.eatenOn,
            notes: meal.notes,
            photos: FoodStore.PhotosDraft(removedPaths: meal.photoPaths)
        ))
        check("remove a photo", cleared, store.errorMessage ?? "")
        check("the path was cleared", store.meal(meal.id)?.photoPath == nil)
        if let oldPath {
            // Fetched straight through the API rather than asked of PhotoCache: the
            // live list behind this screen re-populates the cache while the removal
            // runs. Each fetch signs a fresh URL, so no HTTP cache answers for it.
            var stillThere = false
            do {
                stillThere = !(try await API.fileData(oldPath)).isEmpty
            } catch {
                stillThere = false
            }
            check("the storage object is gone", !stillThere, "\(oldPath) still downloads")
        }

        await store.delete(meal: meal)
        check("delete the meal", store.meal(meal.id) == nil, store.errorMessage ?? "")

        // The store surfaces errors through an alert; a self check that left one
        // set would pop a dialog over whatever gets screenshotted next.
        store.errorMessage = nil

        if failures.isEmpty {
            log.info("--- self check: \(passes, privacy: .public)/\(passes, privacy: .public) passed ---")
        } else {
            log.error("--- self check: \(passes, privacy: .public) passed, FAILED: \(failures.joined(separator: ", "), privacy: .public) ---")
        }
    }

    /// A small solid JPEG, so there is something real to upload.
    private static func swatch() -> Data {
        // Pixels of a debug-only fixture upload, not a UI dimension.
        let side: CGFloat = 240
        let size = CGSize(width: side, height: side)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.systemTeal.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
        return image.jpegData(compressionQuality: 0.8) ?? Data()
    }
}
#endif
