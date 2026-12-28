import Foundation

/// The photo areas in the bucket. A photo's key starts with its area
/// (`meal-photos/<meal_id>/<file>.jpg`), so these only say where an upload goes.
enum StorageArea {
    static let photoBucket = "meal-photos"
    static let recipeBucket = "recipe-photos"
    static let partyBucket = "party-photos"
    static let profileBucket = "profile-photos"
    static let categoryBucket = "category-photos"
}

extension API {
    /// Uploads a photo to `<area>/<ownerID>/…` and returns its key, to store on
    /// the row (`photo_paths`, `photo_path`). `ownerID` is the meal, recipe,
    /// party or user the photo belongs to; the server checks the caller may
    /// write there.
    static func upload(_ data: Data, area: String, ownerID: UUID, contentType: String = "image/jpeg") async throws -> String {
        let boundary = "nomnom-\(UUID().uuidString)"
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        field("area", area)
        field("owner_id", ownerID.uuidString.lowercased())
        let ext = contentType == "image/png" ? "png" : "jpg"
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.\(ext)\"\r\nContent-Type: \(contentType)\r\n\r\n".utf8))
        body.append(data)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))

        struct Uploaded: Decodable { let key: String }
        let answer = try await send("POST", "/api/v1/files", body: body,
                                    contentType: "multipart/form-data; boundary=\(boundary)")
        return try decoder.decode(Uploaded.self, from: answer).key
    }

    /// The photo's bytes. Asks for the signed URL as JSON and fetches it
    /// without the bearer token: storage rejects a request carrying a second
    /// kind of authorization, which following the redirect would send.
    static func fileData(_ key: String) async throws -> Data {
        struct Signed: Decodable { let url: URL }
        let signed: Signed = try await get("/api/v1/files/\(key)", query: ["json": ""])
        let (data, response) = try await session.data(from: signed.url)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw APIError.server(status: (response as? HTTPURLResponse)?.statusCode ?? 0, code: nil, message: "Photo not found")
        }
        return data
    }

    /// Deletes photos the caller may change. Missing keys are not an error.
    static func deleteFiles(_ keys: [String]) async throws {
        for key in keys {
            do { try await delete("/api/v1/files/\(key)") } catch let error as APIError where error.isNotFound {}
        }
    }
}
