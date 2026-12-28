import Foundation

/// What can go wrong talking to the backend. The API answers errors as
/// `{ error, code }`; `message` is its human sentence.
enum APIError: LocalizedError {
    /// The request never got an answer (offline, timeout, DNS).
    case offline(Error)
    /// The server answered with a non-2xx status.
    case server(status: Int, code: String?, message: String)
    /// The answer was not the shape the app expected.
    case decoding(Error)

    var status: Int? {
        if case .server(let status, _, _) = self { return status }
        return nil
    }

    var code: String? {
        if case .server(_, let code, _) = self { return code }
        return nil
    }

    var isNotFound: Bool { status == 404 }

    var errorDescription: String? {
        switch self {
        case .offline: "Can't reach Nom Nom. Check your connection and try again."
        case .server(_, _, let message): message
        case .decoding: "Something went wrong reading the answer from Nom Nom."
        }
    }

    static func from(status: Int, data: Data) -> APIError {
        struct Body: Decodable {
            let error: String?
            let message: String?
            let code: String?
        }
        let body = try? JSONDecoder().decode(Body.self, from: data)
        let message = body?.error ?? body?.message ?? HTTPURLResponse.localizedString(forStatusCode: status).capitalized
        return .server(status: status, code: body?.code, message: message)
    }
}
