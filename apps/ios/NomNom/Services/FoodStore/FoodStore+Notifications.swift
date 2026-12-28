import Foundation

private struct DeviceTokenRegistration: Encodable {
    let apns_token: String
    let environment: String
}

extension FoodStore {

    func registerDeviceToken(_ token: String, environment: String = NotificationManager.apnsEnvironment) async {
        guard !token.isEmpty else { return }
        do {
            try await API.post("/api/v1/device-tokens",
                               body: DeviceTokenRegistration(apns_token: token, environment: environment))
            Self.log.info("Registered APNs device token.")
        } catch {
            Self.log.error("Failed to register device token: \(error.localizedDescription)")
        }
    }

    /// Drops this device's token before sign-out, so a push meant for the
    /// account that just left never lands on whoever signs in next. Must run
    /// while the session is still valid: the delete is scoped to the caller.
    func unregisterCurrentDevice() async {
        guard let token = NotificationManager.shared.deviceToken else { return }
        await unregisterDeviceToken(token)
    }

    func unregisterDeviceToken(_ token: String) async {
        guard !token.isEmpty else { return }
        do {
            try await API.delete("/api/v1/device-tokens/\(token)")
            Self.log.info("Unregistered APNs device token.")
        } catch {
            Self.log.error("Failed to unregister device token: \(error.localizedDescription)")
        }
    }
}
