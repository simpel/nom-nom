import Foundation

/// The one way the app talks to its backend (`apps/web`).
///
/// Every request carries the session's bearer token. Paths are relative to the
/// site root (`/api/v1/meals`, `/api/auth/get-session`). Bodies are `Encodable`
/// values with snake_case keys, as the API reads and writes rows exactly as the
/// database names them. A 401 means the session is gone: the client clears the
/// token and posts `.apiSessionExpired`, and `AuthController` signs out.
///
/// ```swift
/// let meal: Meal = try await API.get("/api/v1/meals/\(id)")
/// let created: Meal = try await API.post("/api/v1/meals", body: NewMeal(...))
/// try await API.delete("/api/v1/meals/\(id)")
/// ```
enum API {
    static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }()

    /// Models decode their own keys; this only covers bare `Date` fields.
    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let string = try decoder.singleValueContainer().decode(String.self)
            return string.count == 10 ? PostgresDate.day(from: string) : PostgresDate.timestamp(from: string)
        }
        return decoder
    }()

    // MARK: - Verbs

    static func get<T: Decodable>(_ path: String, query: [String: String?] = [:]) async throws -> T {
        try decode(try await send("GET", path, query: query))
    }

    static func post<T: Decodable>(_ path: String, body: some Encodable) async throws -> T {
        try decode(try await send("POST", path, body: try encoder.encode(body)))
    }

    static func patch<T: Decodable>(_ path: String, body: some Encodable) async throws -> T {
        try decode(try await send("PATCH", path, body: try encoder.encode(body)))
    }

    static func put<T: Decodable>(_ path: String, body: some Encodable) async throws -> T {
        try decode(try await send("PUT", path, body: try encoder.encode(body)))
    }

    /// A call whose answer is not needed (204, or a body the caller ignores).
    static func call(_ method: String, _ path: String, body: (some Encodable)? = Optional<Empty>.none,
                     query: [String: String?] = [:]) async throws {
        _ = try await send(method, path, query: query, body: try body.map { try encoder.encode($0) })
    }

    static func post(_ path: String, body: some Encodable = Empty()) async throws {
        try await call("POST", path, body: body)
    }

    static func delete(_ path: String, query: [String: String?] = [:]) async throws {
        try await call("DELETE", path, query: query)
    }

    /// `{}` for calls that take no body.
    struct Empty: Codable {}

    // MARK: - Transport

    /// Sends one request and returns the body of a 2xx answer.
    @discardableResult
    static func send(_ method: String, _ path: String, query: [String: String?] = [:],
                     body: Data? = nil, contentType: String = "application/json") async throws -> Data {
        var request = URLRequest(url: url(path, query: query))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpBody = body
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        if let token = TokenStore.token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw APIError.offline(error)
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.offline(URLError(.badServerResponse)) }
        if let token = http.value(forHTTPHeaderField: "set-auth-token"), !token.isEmpty {
            TokenStore.save(token)
        }
        guard (200..<300).contains(http.statusCode) else {
            let error = APIError.from(status: http.statusCode, data: data)
            if http.statusCode == 401, TokenStore.token != nil, !path.hasPrefix("/api/auth/") {
                TokenStore.clear()
                await MainActor.run { NotificationCenter.default.post(name: .apiSessionExpired, object: nil) }
            }
            throw error
        }
        return data
    }

    static func url(_ path: String, query: [String: String?] = [:]) -> URL {
        var components = URLComponents(url: APIConfig.baseURL.appending(path: path), resolvingAgainstBaseURL: false)!
        let items = query.compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
        if !items.isEmpty { components.queryItems = items.sorted { $0.name < $1.name } }
        return components.url!
    }

    private static func decode<T: Decodable>(_ data: Data) throws -> T {
        if T.self == Empty.self, let empty = Empty() as? T { return empty }
        do {
            return try decoder.decode(T.self, from: data.isEmpty ? Data("null".utf8) : data)
        } catch {
            throw APIError.decoding(error)
        }
    }
}

extension Notification.Name {
    /// Posted when the server rejects the stored session.
    static let apiSessionExpired = Notification.Name("apiSessionExpired")
}
