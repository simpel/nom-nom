# Push notifications

How a notification row becomes a banner on someone's phone.

1. The API writes a `notifications` row in the same transaction as the change that caused it
   (`apps/web/src/server/api/notify.ts`). The in-app inbox reads that row and needs no setup.
2. It queues a `push-notification` job, which the worker runs (`apps/web/src/server/jobs/push-notification.ts`).
3. The job checks the person's notification settings, signs an APNs token and sends to each of their devices
   (`apps/web/src/server/jobs/push/`). Kinds with no other email are also emailed.

Without the settings below, the push is skipped and logged.

| Setting | Value |
|--------|-------|
| `APNS_KEY_ID` | `72Z5583A35` (the APNs key in `keys/notifications/`) |
| `APNS_TEAM_ID` | `D4F66LSYSF` |
| `APNS_BUNDLE_ID` | `se.joelsanden.nomnom` |
| `APNS_PRIVATE_KEY` | contents of `keys/notifications/AuthKey_72Z5583A35.p8` |

Production settings live in Coolify (`coolify/apps/nom-nom.mjs` in simpel/infra); local ones in `apps/web/.env.local`.

On iOS, `Services/NotificationManager.swift` asks for permission, captures the device token and opens a tapped
notification. `Services/FoodStore/FoodStore+Notifications.swift` registers the token with the API.
