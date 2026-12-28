import Foundation

/// What `POST /api/v1/parties` and `POST /party-invites/:id/accept` answer: the party and its members.
struct PartyWithMembers: Decodable {
    let party: Party
    let members: [PartyMember]
}

/// `GET /api/v1/parties/:id`: one party with the members, invites and profiles the viewer may see.
struct PartyDetailPayload: Decodable {
    let party: Party
    let members: [PartyMember]
    let invites: [PartyInvite]
    let profiles: [Profile]
}

/// `DELETE /api/v1/parties/:id/members/:userId`: whether the last one out deleted the party.
private struct MemberRemoval: Decodable {
    let partyDeleted: Bool

    enum CodingKeys: String, CodingKey {
        case partyDeleted = "party_deleted"
    }
}

private struct NewPartyBody: Encodable {
    let name: String
    let about: String
    let is_public: Bool
}

extension FoodStore {

    @discardableResult
    func createParty(
        name: String,
        about: String = "",
        isPublic: Bool = false,
        photos: [Data] = []
    ) async -> Party? {
        let trimmed = name.trimmedName
        guard !trimmed.isEmpty else { return nil }
        do {
            // The server picks the id and invite code; photos are uploaded to the new party after.
            let answer: PartyWithMembers = try await API.post("/api/v1/parties", body: NewPartyBody(
                name: trimmed,
                about: about.trimmingCharacters(in: .whitespacesAndNewlines),
                is_public: isPublic
            ))
            var created = answer.party
            let uploadedPaths = (try? await uploadPartyPhotos(photos, partyID: created.id)) ?? []
            if !uploadedPaths.isEmpty, let withPhotos: Party = try? await API.patch(
                "/api/v1/parties/\(created.id)", body: PartyPatch(photo_paths: uploadedPaths)
            ) {
                created = withPhotos
            }

            parties.append(created)
            partyMembers.removeAll { $0.partyID == created.id }
            partyMembers.append(contentsOf: answer.members)
            reindex()
            currentParty = created
            errorMessage = nil
            return created
        } catch {
            errorMessage = Self.describe(error)
            return nil
        }
    }

    /// Fetches a single party (plus its members/invites) directly by ID when
    /// it isn't in the local cache yet — e.g. a deep link into a party the
    /// user was just invited to, which the last full `load()` predates.
    /// A pending invitee may read the party they were invited to.
    func fetchPartyIfMissing(_ id: UUID) async {
        guard partyByID[id] == nil else { return }
        do {
            try await mergePartyDetail(id)
            errorMessage = nil
        } catch {
            Self.log.error("fetchPartyIfMissing failed for \(id): \(error.localizedDescription)")
        }
    }

    /// Reads one party with its members, invites and profiles and merges them into the store.
    func mergePartyDetail(_ id: UUID) async throws {
        let detail: PartyDetailPayload = try await API.get("/api/v1/parties/\(id)")
        if let idx = parties.firstIndex(where: { $0.id == id }) {
            parties[idx] = detail.party
        } else {
            parties.append(detail.party)
        }
        partyMembers.removeAll { $0.partyID == id }
        partyMembers.append(contentsOf: detail.members)
        for invite in detail.invites {
            if let idx = partyInvites.firstIndex(where: { $0.id == invite.id }) {
                partyInvites[idx] = invite
            } else {
                partyInvites.append(invite)
            }
        }
        for profile in detail.profiles { profiles[profile.id] = profile }
        reindex()
    }

    func updateParty(_ party: Party, name newName: String) async {
        let trimmed = newName.trimmedName
        guard !trimmed.isEmpty, trimmed != party.name else { return }
        do {
            let updated: Party = try await API.patch("/api/v1/parties/\(party.id)", body: PartyPatch(name: trimmed))
            replaceLocal(party: updated)
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    func leaveParty(_ party: Party) async {
        do {
            let removal = try await removeMembership(of: userID, from: party.id)
            partyMembers.removeAll { $0.partyID == party.id && $0.userID == userID }
            if removal.partyDeleted || !partyMembers.contains(where: { $0.partyID == party.id }) {
                parties.removeAll { $0.id == party.id }
            }
            if currentParty?.id == party.id {
                currentParty = nil
            }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }

    private func removeMembership(of memberID: UUID, from partyID: UUID) async throws -> MemberRemoval {
        let data = try await API.send("DELETE", "/api/v1/parties/\(partyID)/members/\(memberID)")
        return try API.decoder.decode(MemberRemoval.self, from: data)
    }

    func removeMember(user targetUserID: UUID, from party: Party) async {
        do {
            let removal = try await removeMembership(of: targetUserID, from: party.id)
            partyMembers.removeAll { $0.partyID == party.id && $0.userID == targetUserID }
            if removal.partyDeleted || !partyMembers.contains(where: { $0.partyID == party.id }) {
                parties.removeAll { $0.id == party.id }
                if currentParty?.id == party.id {
                    currentParty = nil
                }
            }
            reindex()
            errorMessage = nil
        } catch {
            errorMessage = Self.describe(error)
        }
    }
}
