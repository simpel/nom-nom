import Foundation

/// Configuration for RevenueCat and in-app billing.
///
/// Use the `#if DEBUG` macro to switch between your Sandbox keys (for local testing 
/// and TestFlight without real charges) and your Production keys (for the live App Store).
enum BillingConfig {

    /// Feature flag: whether Nom Nom Pro is paid for. Off, RevenueCat is never configured
    /// or called and "Unlock with Pro" opens ProSignUpSheet, which turns Pro on for free.
    /// Turn it on together with `PRO_PAYMENTS_ENABLED` on the server (`apps/web/env.example`)
    /// and put RevenueCat back in the privacy policy.
    static let paymentsEnabled = false

    #if DEBUG
    /// RevenueCat Public API Key for Sandbox / Development
    static let revenueCatKey = "test_POkASvbxfrOxxzZbnPjsTqLLEzG"
    #else
    /// RevenueCat Public API Key for Production
    /// (Replace with live key when deploying)
    static let revenueCatKey = "appl_mjcGoFuwMSsgiDmnpAIRXaseutb"
    #endif
    
    /// The Entitlement ID set up in your RevenueCat Dashboard
    static let entitlementID = "nomnom_let_s_eat_together_pro"
}
