import Foundation

/// A store failure already put into words (`FoodStore.errorMessage`), thrown so a
/// `FormSession.save` commit can treat every store API the same way.
struct StoreError: LocalizedError {
    let errorDescription: String?
}

extension FoodStore {

    /// Turns the store's last `errorMessage` into a thrown error and clears it, so
    /// `Bool` / `Void` / optional store APIs can be used inside a `FormSession.save`
    /// commit. Pass `succeeded: false` when the API reported failure; it then throws
    /// even if no message was set.
    func throwIfFailed(_ succeeded: Bool = true) throws {
        if let message = errorMessage {
            errorMessage = nil
            throw StoreError(errorDescription: message)
        }
        if !succeeded {
            throw StoreError(errorDescription: "Something went wrong. Please try again.")
        }
    }

    /// Shows the alert when the account's one AI photo a day is used up. Other
    /// failures of a background photo stay silent.
    func showDailyLimit(_ error: Error) {
        guard (error as? APIError)?.code == "daily_limit" else { return }
        errorMessage = Self.describe(error)
    }

    static func describe(_ error: Error) -> String {
        if let error = error as? StoreError, let message = error.errorDescription {
            return message
        }

        if let error = error as? APIError {
            switch error {
            case .offline:
                return "Can't reach the server. Check your connection and try again."
            case .decoding:
                return error.errorDescription ?? "Something went wrong. Please try again."
            case .server(let status, let code, let message):
                switch (status, code) {
                case (400, "invalid"):
                    return "The server rejected those values."
                case (429, "daily_limit"):
                    return message
                case (429, _):
                    return "The AI service is currently busy. Please wait a moment and try again."
                case (502, "ai_failed"):
                    return "The AI couldn't make sense of that. Please try again."
                case (502, _), (503, _), (504, _):
                    return "Could not reach the server. Please try again."
                default:
                    // The API answers errors as one human sentence (`{ error, code }`).
                    return message
                }
            }
        }

        let text = error.localizedDescription.lowercased()
        if text.contains("could not connect") || text.contains("offline")
            || text.contains("network") || text.contains("connection")
            || text.contains("appears to be offline") {
            return "Can't reach the server. Check your connection and try again."
        }

        return error.localizedDescription
    }
}
