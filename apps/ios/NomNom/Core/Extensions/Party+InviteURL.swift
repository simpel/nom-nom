import Foundation

extension Party {
    /// The query that names the party in an invite link: its invite code, which the
    /// server needs to let someone ask to join a private party. A party id only works
    /// for public parties, so it is the fallback when the code isn't known.
    private var inviteQuery: String {
        if let inviteCode, !inviteCode.isEmpty,
           let encoded = inviteCode.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            return "code=\(encoded)"
        }
        return "party_id=\(id.uuidString)"
    }

    /// Standard deep link URL for joining/viewing this dinner party.
    var inviteURL: URL {
        URL(string: "nomnom://invite?\(inviteQuery)") ?? URL(string: "nomnom://party/\(id.uuidString)")!
    }

    /// App Store / web universal landing URL fallback if configured.
    var webInviteURL: URL {
        URL(string: "https://www.nomnom.casa/invite?\(inviteQuery)") ?? inviteURL
    }

    /// Default invitation message text for system share sheet (iMessage, WhatsApp, AirDrop, etc.).
    var shareMessage: String {
        let base = "Join \(name) on Nom Nom so we can share meals, recipes, and ratings together!"
        guard let inviteCode else { return base }
        return "\(base) Invite code: \(inviteCode)"
    }
}
