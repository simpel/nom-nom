# Releasing Nom Nom

What has to happen between here and an App Store build, in the order it has to
happen. Each phase depends on the one before it.

**Legend** — 🔴 blocks submission · 🟡 blocks automation or hurts review · ⚪ nice to have

---

## Phase 0 — Apple Developer Program

Nothing else can start until this exists.

- [x] 🔴 **Enrol in the Apple Developer Program** — **done.** Team `D4F66LSYSF`.
      Confirmed by the signing identities on this machine: `Apple Distribution:
      Joel Sanden (D4F66LSYSF)` and a Mac App Store distribution certificate, both
      issued only to members.
- [ ] 🔴 **Register the App ID** `se.joelsanden.nomnom` in Certificates, Identifiers & Profiles.
      Enable the **Push Notifications** capability while you're there.
- [ ] 🔴 **Create the app record** in App Store Connect using that same bundle ID.

> The bundle ID is permanent once submitted. It was renamed to `se.joelsanden.nomnom`
> ahead of this precisely so it never has to change again.

---

## Phase 1 — Code that must land first

### 🔴 Account deletion — the one real blocker

App Store Review **Guideline 5.1.1(v)**: any app that lets users create an account
must let them delete it from inside the app. Nom Nom creates accounts on first
sign-in.

Done: Settings has a confirmed delete action, and the API removes the account, its rows and its photos
(`DELETE /api/v1/me`).

- [ ] 🔴 Verify: delete an account, confirm zero rows in all 8 tables *and* an empty bucket prefix

### 🔴 App icon

`Assets.xcassets/AppIcon.appiconset/` declares a 1024×1024 slot with **no image
file**. A build with no icon is rejected automatically before review.

- [x] 🔴 **Done** — 1024×1024 PNG added to `NomNom/Assets.xcassets/AppIcon.appiconset/AppIcon.png`

### 🟡 Export compliance key

`ITSAppUsesNonExemptEncryption` isn't set, so every single upload stops to ask you
the encryption question by hand — which also blocks unattended CI.

- [x] 🟡 **Done** — `INFOPLIST_KEY_ITSAppUsesNonExemptEncryption = NO` is set on both
      build configs in `project.pbxproj`.

> `NO` is the correct answer when the only cryptography is HTTPS, which is the case
> here. If that ever stops being true, this has to be revisited.

### ⚪ Sign in with Apple — probably *not* required

Guideline 4.8 only bites when an app offers **third-party or social** login.
Nom Nom's emailed code is first-party, so 4.8 shouldn't apply and this shouldn't
block you. Worth a second look before submitting, since a wrong reading costs a
rejection cycle.

- [ ] ⚪ Confirm 4.8 doesn't apply, or add Sign in with Apple. No longer blocked by
      the account — that exists now — so this is purely a reading of the guideline.

---

## Phase 2 — Production backend

- [ ] 🔴 `https://www.nomnom.casa/api/health` answers 200. Merging the release-please PR deploys it to Coolify
      (`release.yml`).
- [ ] 🔴 Sign-in codes arrive by email (Resend)
- [ ] 🟡 Push works: see [docs/PUSH_NOTIFICATIONS.md](docs/PUSH_NOTIFICATIONS.md)

---

## Phase 3 — Verify the release build

Everything verified so far ran against a **local** backend in a Debug build. The
Release path — production backend, `#if DEBUG` code stripped — has never
been exercised end to end. Do it before you ship, not after.

- [ ] 🔴 Archive a Release build and run it on a real device
- [ ] 🔴 Sign in with a **real** address against production
- [ ] 🔴 Log a meal with a photo; confirm the row and the object land in production
- [ ] 🔴 Invite a second real account and rate from it
- [ ] 🟡 Confirm `DevSignInMenu` / `DevSelfCheck` / `SampleData` are absent from the Release binary
      (all three are `#if DEBUG`-guarded — confirm, don't assume)

> On a physical device `127.0.0.1` is the phone, not your Mac — which is exactly why
> Release must point at production. That's already handled in
> `APIConfig.swift`, but it's the kind of thing to see working rather than read.

---

## Phase 4 — Store listing

- [ ] 🔴 **Privacy policy URL** — required for any app with accounts. Must cover email
      addresses, photos, and the fact that invitees can see a meal you shared with them.
- [ ] 🔴 **App Privacy** answers — you collect **Email** (account) and **Photos** (user content),
      both linked to identity. Answering these wrong is a common rejection.
- [ ] 🔴 Screenshots — 6.9" iPhone at minimum; the four tabs with sample data look fine
- [ ] 🔴 Name, subtitle, description, keywords, support URL
- [ ] 🔴 Age rating questionnaire
- [ ] ⚪ Set `MARKETING_VERSION` to `1.0` deliberately (it's already 1.0)

---

## Phase 5 — Ship

- [ ] Archive → upload to TestFlight
- [ ] Install from TestFlight and repeat Phase 3 once on the TestFlight build
- [ ] Submit for review

---

## Deliberately not blocking

- **Push notifications.** Built, but skipped until the `APNS_*` settings exist in production. The in-app inbox
  works alone meanwhile. See [docs/PUSH_NOTIFICATIONS.md](docs/PUSH_NOTIFICATIONS.md).
- **Offline mode.** Needs `updated_at` and tombstones in the schema first. A v1.1 conversation.
- **Test target.** There isn't one. `RankingCore` is pure and testable and the API
  tests plus `DevSelfCheck` cover the backend, but nothing automated
  presses a button. Worth having before the *second* release; not a gate on the first.

---

## Shortest path

If you only read one thing: **enrol** → **account deletion** → **app icon** →
**production backend** → **verify a Release build against it**. Those five are the
difference between "submittable" and "rejected". Everything else is paperwork.

See [CI.md](CI.md) for automating the build-and-upload half of this.
