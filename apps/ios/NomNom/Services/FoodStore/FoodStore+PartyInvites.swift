import Foundation

private struct NewInviteBody: Encodable {
    let party_id: UUID
    var invitee_email: String? = nil
    var invitee_id: UUID? = nil
}

/// `POST /api/v1/party-invites/:id/accept`: the accepted invite, its party and members.
private struct AcceptedInvite: Decodable {
    let invite: PartyInvite
    let party: Party
    let members: [PartyMember]
}

/// `POST /api/v1/party-invites/:id/resend`: whether the email went, or why not.
private struct ResendResult: Decodable {
    let sent: Bool
    let reason: String?
}

extension FoodStore {

    /// Finds profiles of people the user has interacted with who are not yet in the target party.
    func recentUninvitedProfiles(for partyID: UUID) -> [Profile] {
        let currentMemberIDs = Set(members(of: partyID).map(\.id))
        let pendingInviteeIDs = Set(invites(forParty: partyID).compactMap(\.inviteeID))

        var candidateProfiles: [Profile] = []
        for (id, profile) in profiles {
            if id == userID { continue }
            if currentMemberIDs.contains(id) { continue }
            if pendingInviteeIDs.contains(id) { continue }
            candidateProfiles.append(profile)
        }
        return candidateProfiles.sorted { $0.shownName.localizedCompare($1.shownName) == .orderedAscending }
    }

    /// Invites a user to a dinner party by email address. The server links an address
    /// with an account to it, reopens a declined or used invite, and sends the email.
    @discardableResult
    func inviteToParty(email rawEmail: String, party: Party) async -> Bool {
        let email = rawEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard email.contains("@") else {
            errorMessage = "That doesn't look like an email address."
            return false
        }
        return await sendInvite(
            NewInviteBody(party_id: party.id, invitee_email: email),
            alreadyInvited: "\(email) is already invited to this party."
        )
    }

    /// Invites an existing profile to a party by user ID.
    @discardableResult
    func inviteToParty(profile: Profile, party: Party) async -> Bool {
        await sendInvite(
            NewInviteBody(party_id: party.id, invitee_id: profile.id),
            alreadyInvited: "\(profile.shownName) is already invited to this party."
        )
    }

    private func sendInvite(_ body: NewInviteBody, alreadyInvited: String) async -> Bool {
        do {
            let invite: PartyInvite = try await API.post("/api/v1/party-invites", body: body)
            upsertLocal(invite: invite)
            reindex()
            try? await loadProfiles()
            errorMessage = nil
            return true
        } catch let error as APIError where error.code == "already_invited" {
            errorMessage = alreadyInvited
            return false
        } catch {
            errorMessage = Self.describe(error)
            return false
        }
    }

    private func upsertLocal(invite: PartyInvite) {
        if let idx = partyInvites.firstIndex(where: { $0.id == invite.id }) {
            partyInvites[idx] = invite
        } else {
            partyInvites.append(invite)
        }
    }

    /// Joins the party: the server adds the member, drops a follow and marks the invite accepted.
    func acceptPartyInvite(_ invite: PartyInvite) async {
        do {
            let answer: AcceptedInvite = try await API.post("/api/v1/party-invites/\(invite.id)/accept", body: API.Empty())
            partyMembers.removeAll { $0.partyID == invite.partyID }
            partyMembers.append(contentsOf: answer.members)
            upsertLocal(invite: answer.invite)
            partyFollowers.removeAll { $0.partyID == invite.partyID && $0.userID == userID }
            if let idx = parties.firstIndex(where: { $0.id == answer.party.id }) {
                parties[idx] = answer.party
            } else {
                parties.append(answer.party)
            }
            reindex()
            // Someone who joined through an invite (and has no party yet) lands in it.
            if currentParty == nil { currentParty = party(invite.partyID) }
            try? await loadProfiles()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func declinePartyInvite(_ invite: PartyInvite) async {
        do {
            let declined: PartyInvite = try await API.post(
                "/api/v1/party-invites/\(invite.id)/decline", body: API.Empty()
            )
            upsertLocal(invite: declined)
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func revokePartyInvite(_ invite: PartyInvite) async {
        do {
            try await API.delete("/api/v1/party-invites/\(invite.id)")
            partyInvites.removeAll { $0.id == invite.id }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    @discardableResult
    /// The name a pending invite shows in a member list: the invitee's name when they
    /// have an account, else the address.
    func displayName(for invite: PartyInvite) -> String {
        if let id = invite.inviteeID, let profile = profiles[id] { return profile.shownName }
        return invite.inviteeEmail ?? "Invited member"
    }

    /// Pending invites to `partyID`, oldest first, for the bottom of its member lists.
    func pendingInvites(forParty partyID: UUID) -> [PartyInvite] {
        invites(forParty: partyID).filter(\.isPending).sorted { $0.createdAt < $1.createdAt }
    }

    /// Emails a pending invite again. False (with a message) when nothing was sent.
    func resendPartyInvite(_ invite: PartyInvite) async -> Bool {
        do {
            let result: ResendResult = try await API.post("/api/v1/party-invites/\(invite.id)/resend", body: API.Empty())
            // `logged`: a dev server without an email provider printed it instead.
            guard result.sent || result.reason == "logged" else {
                Self.log.info("Party invite not resent: \(result.reason ?? "unknown", privacy: .public)")
                errorMessage = result.reason == "opted_out"
                    ? "They've turned off invite emails."
                    : "The invite couldn't be sent again. Try later."
                return false
            }
            errorMessage = nil
            return true
        } catch {
            Self.log.error("resend party invite failed: \(error.localizedDescription)")
            errorMessage = Self.describe(error)
            return false
        }
    }
}
