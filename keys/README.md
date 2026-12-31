# Apple signing keys

Local-only. Nothing in this directory except this file is tracked (see `.gitignore`).

Nom Nom uses **two** Apple `.p8` keys, deliberately kept separate so a leak of
one never forces rotation of the other:

| Path | Apple key capability | Key ID | Used by |
|------|----------------------|--------|---------|
| `keys/signinwithapple/AuthKey_D722M2ZZ9T.p8` | Sign in with Apple | `D722M2ZZ9T` | Nothing now: the app signs in with Apple's native ID token, which needs no key |
| `keys/notifications/AuthKey_72Z5583A35.p8` | Apple Push Notifications service | `72Z5583A35` | The worker in `apps/web`, as `APNS_PRIVATE_KEY` |

Keys are created at <https://developer.apple.com/account/resources/authkeys/list>.
Apple only lets you download a key once — if you lose it, revoke and reissue.

The old combined key `6FLDB732GY` was committed to git and is compromised.
It must stay revoked.

How the push pipeline works: [`docs/PUSH_NOTIFICATIONS.md`](../docs/PUSH_NOTIFICATIONS.md).
