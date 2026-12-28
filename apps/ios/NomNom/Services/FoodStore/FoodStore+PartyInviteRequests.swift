import Foundation

/// Why an invite code didn't resolve to a party.
enum PartyInviteRequestError: LocalizedError {
    case notFound
    case failed(String)

    var errorDescription: String? {
        switch self {
        case .notFound: return "No dinner party uses that code. Check it and try again."
        case .failed(let message): return message
        }
    }
}

extension FoodStore {

    private struct RequestInviteBody: Encodable {
        var party_id: UUID?
        var code: String?
    }

    private struct RequestedInvite: Decodable {
        let partyID: UUID

        enum CodingKeys: String, CodingKey {
            case partyID = "party_id"
        }
    }

    /// Files a pending invite for the viewer from a public party's link, so it lands in
    /// the inbox to accept or decline. Returns the party id; a member gets it back as is.
    /// A private party takes its invite code (`requestPartyInvite(code:)`): the server
    /// only accepts a bare id for a public one.
    @discardableResult
    func requestPartyInvite(partyID: UUID) async -> UUID? {
        do {
            return try await requestInvite(RequestInviteBody(party_id: partyID))
        } catch PartyInviteRequestError.notFound {
            // A private party's id link (the invite email's) works only for someone
            // already invited: their invite is already in the inbox.
            await refreshPartyInvites(partyID: partyID)
            if pendingInvite(toParty: partyID) != nil || isMember(of: partyID) { return partyID }
            errorMessage = PartyInviteRequestError.notFound.localizedDescription
            return nil
        } catch {
            errorMessage = error.localizedDescription
            return nil
        }
    }

    /// The same from an invite link that carries the party's code (`/invite?code=…`).
    @discardableResult
    func requestPartyInvite(linkCode code: String) async -> UUID? {
        do {
            return try await requestInvite(RequestInviteBody(code: code))
        } catch {
            errorMessage = error.localizedDescription
            return nil
        }
    }

    /// The same from a typed or pasted invite code (onboarding's "I have an invite").
    /// A pasted invite link works too: its code (or a public party's id) is read out of it.
    func requestPartyInvite(code raw: String) async throws -> UUID {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if let url = URL(string: trimmed), let link = DeepLink(url: url) {
            switch link {
            case .partyInviteCode(let code): return try await requestInvite(RequestInviteBody(code: code))
            case .partyInvite(let id): return try await requestInvite(RequestInviteBody(party_id: id))
            default: break
            }
        }
        return try await requestInvite(RequestInviteBody(code: trimmed))
    }

    private func requestInvite(_ body: RequestInviteBody) async throws -> UUID {
        let partyID: UUID
        do {
            let answer: RequestedInvite = try await API.post("/api/v1/party-invites/request", body: body)
            partyID = answer.partyID
        } catch let error as APIError where error.isNotFound {
            throw PartyInviteRequestError.notFound
        } catch {
            throw PartyInviteRequestError.failed(Self.describe(error))
        }
        await refreshPartyInvites(partyID: partyID)
        return partyID
    }

    /// Re-reads what an invite touches: the party, its invite rows and the inbox.
    private func refreshPartyInvites(partyID: UUID) async {
        do {
            try await mergePartyDetail(partyID)
            let inbox: [AppNotification] = try await API.get("/api/v1/notifications")
            notifications = inbox
            reindex()
            try await loadProfiles()
        } catch {
            Self.log.error("refreshPartyInvites failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    /// The viewer's pending invite to a party, if any.
    func pendingInvite(toParty partyID: UUID) -> PartyInvite? {
        pendingPartyInvites.first { $0.partyID == partyID }
    }
}
