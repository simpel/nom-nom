# Nom Nom

An iOS app for keeping track of what you cooked, whether the kids ate it, and what
to cook next. The backend in `apps/web` is the source of truth: recipes, meals, household members and
verdicts live in Postgres, photos in a private S3 bucket. One person can cook
and invite others to rate it.

Sign-in is an emailed six-digit code — no password, and signing in for the first
time creates the account.

Open `apps/ios/NomNom.xcodeproj` in Xcode and run. Deployment target iOS 17. A debug build
talks to the local web server; see [Running it](#running-it).

> Earlier versions kept everything on-device with SwiftData and no account. That
> layer is gone — the app now requires a login and a network connection, and there
> is no offline mode. `RankingCore` is the only part that came across untouched.

## The four tabs

**Log** — the diary. Photo (camera or library), a title, a date, and a verdict per
kid: 😋 loved / 😐 ok / 🙅 nope. Leaving a verdict blank means "didn't catch it",
which is ignored by the ranking rather than counted as a bad score.

**Calendar** — a month grid where each day shows the food's photo, with a coloured
dot per meal for how the day went. Tap a day to see its meals, or add one straight
onto that date.

**What to eat** — a ranked list of what to cook next, with a filter sheet.

**Inbox** — meals other people asked you to rate, answerable with one tap from the
list, plus a record of who rated your cooking.

## Running it

Needs Docker, pnpm and Xcode.

```bash
pnpm install
cp packages/db/env.example packages/db/.env      # first time only
cp apps/web/env.example apps/web/.env.local      # first time only; read the comments in it
pnpm db:up                                       # Postgres and photo storage in Docker
pnpm db:deploy && pnpm db:seed:dev               # migrations, reference data and test people
pnpm --filter web dev                            # the API, website and /admin
pnpm ios                                         # build and run the app in the simulator
```

A debug build uses `http://127.0.0.1:3060`; a release build uses `https://www.nomnom.casa`
(`Services/API/APIConfig.swift`).

### Signing in

Debug builds have **Sign in as test user** on the sign-in screen, and the website has **Dev login**
at the bottom right (it includes an admin). Both work only against `next dev` with a local database.
Any other address works too: the sign-in code is printed in the web server's log.

### Hot reload

Save a view file and the running app picks up the change in about a second, without
relaunching and without losing where you were — still signed in, still on the same
tab, same scroll position.

Two packages do it. [InjectionLite](https://github.com/johnno1962/InjectionLite) is
the engine: it watches for saved sources, recompiles the one file, and rebinds its
symbols in the running process. [Inject](https://github.com/krzysztofzablocki/Inject)
is the SwiftUI half — `@ObserveInjection` listens for the swap and
`.enableInjection()` re-renders. Both are plain SPM dependencies; there is no
menu-bar app to install or remember to start.

Nothing to run. ⌘R, edit, save:

```
🔄 [SuggestionsView.swift] Recompiling
⚡ Compiled in 818ms
✅ Hot reload complete - Rebound 5 symbols
```

**What reloads:** the body of any function, which in practice means view bodies —
layout, colours, strings, conditions, the scoring weights in `RankingCore`.

**What needs a normal ⌘R:** anything that changes the shape of a type rather than
its behaviour. Adding or removing a stored property, a new `@State`, a new case on
an enum, a new file, a changed function signature. If a save seems to do nothing,
that's the reason — rebuild and carry on.

Every top-level view in a file carries the two Inject lines, so every file is
covered; sub-views in the same file come along with it.

#### The three settings this needed

All three are on the **Debug** configuration only, and `project.pbxproj` is the only
place they live:

- `OTHER_LDFLAGS = -Xlinker -interposable` — without it the symbols are bound
  directly and cannot be swapped.
- `SWIFT_COMPILATION_MODE = singlefile` — injection recompiles one file, so whole-module
  is no good. Release stays on `wholemodule`.
- `EMIT_FRONTEND_COMMAND_LINES = YES` — Xcode 16.3 stopped logging the compiler
  invocations that InjectionLite reads to know how to recompile a file.

There is also a launch argument in the scheme,
`-HotReloadingBuildLogsDir $(BUILD_DIR)/../../Logs/Build/current.xcactivitylog`.
InjectionLite finds the build log by watching one land while the app is already
running, which never happens on a plain Run — so the path is handed over up front
instead, as a `UserDefaults` key read out of `NSArgumentDomain`. The filename is
ignored; only the directory matters, and the newest log in it is the one scanned. If
the console says `⚠️ Logs dir not initialised`, that argument is what to look at.

#### It does not ship

`InjectionLite` guards its whole implementation behind `#if DEBUG`, and the linker
flag is Debug-only. Checked rather than assumed — a release build has no
`OTHER_LDFLAGS`, and the binary contains zero occurrences of `InjectionLite`,
`xcactivitylog`, or the watcher's startup string.

## Keeping the names consistent

The thing that makes the rest work is that "Tacos" cooked in March and "tacos"
cooked in June are the same recipe. Three mechanisms, in
[`RecipeRepository.swift`](apps/ios/NomNom/Features/Suggestions/Engine/RecipeRepository.swift) and
[`String+Matching.swift`](apps/ios/NomNom/Core/Extensions/String+Matching.swift):

1. **Ranked autofill** under the title field — exact match, then whole-name prefix,
   then word prefix ("kött" → "Köttbullar"), then substring, then near-typo. Ties
   break towards recipes you cook often and recently.
2. **Inline ghost completion** — the rest of the best prefix match appears greyed
   out; tap the arrow to accept it.
3. **"Did you mean …?"** — if what you typed is one or two edits from an existing
   recipe, the app offers to use the existing name instead. This is the safety net
   for the case where you skipped the suggestions and typed "Pancaks".

Matching is done on a folded key (lowercased, accents stripped, punctuation
collapsed), so `Köttbullar & mos` and `kottbullar mos` land on the same recipe.

The client's find-or-create is the friendly path, not the guarantee: that is
`unique (owner_id, normalized_name)` in the database. Two devices logging "Tacos" at
once both miss locally and both insert, and the loser gets a `23505` — which
`FoodStore` treats as "go and read the row that won" rather than an error.

## How the suggestions are scored

The maths lives in [`RankingCore.swift`](apps/ios/NomNom/Features/Suggestions/Engine/RankingCore.swift),
which is deliberately free of SwiftData and SwiftUI so it can be reasoned about on
its own. [`SuggestionEngine.swift`](apps/ios/NomNom/Features/Suggestions/Engine/SuggestionEngine.swift)
adapts the models onto it, applies the filters, and writes the explanation chips.

Each recipe gets five numbers:

| Term | Meaning |
| --- | --- |
| **like** | Recency-weighted mean verdict, 0–1. Each verdict decays with a 180-day half-life, so a recipe they hated 18 months ago isn't condemned forever. |
| **readiness** | `1 − exp(−days / τ)`, where τ is the recipe's *own* average gap between servings (clamped 4–60 days). A weekly staple feels overdue after a week; something you make twice a year does not. |
| **exploration** | `1 / √(1 + verdicts)` — a UCB-flavoured bonus for recipes you know least about, so ratings get more reliable over time instead of the same five meals circling forever. |
| **weekday** | Share of servings that landed on today's weekday, so taco Friday surfaces on Fridays. |
| **dislike** | Ramps 0 → 1 as the *least* happy eater's score falls from "ok" to "nope". Subtracted, so one kid's hard no can sink an otherwise popular recipe. |

A recipe with no verdicts scores a neutral 0.5 on *like* rather than 0 — it isn't
punished for being unknown. A recipe never cooked gets readiness 0.7, not 1.0:
without any history it isn't overdue, it's just available, and letting both
readiness and exploration max out would double-count novelty.

### The four modes

Same five numbers, different weights — that's all a mode is.

| Mode | Leans on |
| --- | --- |
| **Balanced** | Liked food you haven't had lately, with a small nudge towards the barely-tried. |
| **Favourites** | Almost pure popularity; ignores exploration entirely and doubles the dislike penalty. |
| **Overdue** | Rotation first, even for merely-ok recipes. |
| **Adventurous** | The recipes you know least about. |

### The filters

- **Must be liked by** — per kid, keeps only recipes whose recent verdicts from that
  person average out to a yes (≥ 0.55).
- **Not eaten for at least N days** — a hard rotation floor on top of the soft
  readiness curve.
- **Hide recipes somebody disliked** (on by default) — drops anything where the
  worst verdict is below "ok"; catches both a named kid's no and an unnamed
  "nobody liked it".
- **Include recipes we've never rated** — off means known quantities only.
- **Tags** — free-form, entered on the meal (`quick`, `oven`, `veggie`, `friday`…).

Every row carries chips saying *why* it's there ("Everyone's happy", "Overdue — 34
days", "Elsa yes, Vidar no", "Only tried once"), and **Show scores** in the section
header reveals the raw number. Tapping a row breaks the score into its parts. A
ranking you can't interrogate is one you stop trusting.

## Layout

Monorepo (pnpm + Turborepo): `apps/ios` (this app), `apps/web` (Next.js site + `/admin`
dashboard), `packages/db` (Prisma schema, migrations, seed), `packages/*` (shared lint/TS
config). Full folder-by-folder rules live in [AGENTS.md](AGENTS.md). Shape, condensed:

```
apps/ios/NomNom/
  App/          Root navigation & app lifecycle (RootTabView, RootView, NomNomApp)
  Features/     Auth, Calendar, Diary, Insights, Notifications, Parties,
                Recipes, Settings, Suggestions — each with Views/ + Components/
                (+ Engine/ where there's non-UI logic, e.g. Suggestions, Recipes)
  Core/         Components/ (AppButton, design-system primitives), Design/ (tokens),
                Extensions/, Fonts/, Parsing/
  Domain/       Plain models — Meal, Recipe, Party, Profile, Reaction, HealthIndex,
                PostgresDate — no UI code
  Services/     FoodStore/ (every read & write, split FoodStore+<Domain>.swift),
                API/ (APIClient, TokenStore, PhotoCache), Billing/ (RevenueCat)
```

Auth lives in `Features/Auth` (`AuthController`, `Dev/DevSelfCheck`); recipe-name
matching (`RecipeRepository`, `String+Matching`) lives in `Features/Suggestions/Engine`
and `Core/Extensions` respectively — see [Keeping the names consistent](#keeping-the-names-consistent).

Each row type has a matching insert or patch struct (`NewMeal`, `MealPatch`, …)
rather than being `Encodable` itself, because the database fills in `id` and
`created_at` and sending our own would fight the defaults.

`FoodStore` holds the whole visible dataset in memory. That fits the problem rather
than ducking it: the ranking needs every serving of every recipe to work out a
rotation rhythm, so there is no useful partial load, and a household's few hundred
meals is nothing. One fetch on sign-in, then the arrays are patched as writes
succeed.

The API decides what each person may see, so those arrays hold my rows *plus*
the meals other people invited me to. The `myRecipes` / `myMeals` accessors draw that
line for the views — the diary should show what I cooked, not somebody else's
dinner.

### Photos

Downscaled to 1600px and JPEG-encoded, then uploaded with `POST /api/v1/files` to one private S3 bucket.
Rows store the key, and reads go through short-lived signed URLs. `PhotoCache` keeps the bytes in memory and
on disk, so scrolling doesn't fetch the same photo again. A replaced photo gets a new key, so a cached one
never needs invalidating.

## Verifying the ranking

`RankingCore.swift` has no framework dependencies, so it can be exercised directly
against a frozen `now` — feed it a fixture of recipes and check the four modes order
them the way you'd expect. That's how the weights above were tuned: the first pass
put a never-cooked recipe above the kids' favourites in Balanced mode, which is what
surfaced the readiness/exploration double-count.

## Not done yet

- **No offline mode.** Every read and write goes to the API, so the app needs a
  connection and shows an error without one. Nothing is queued or retried. Going
  offline-capable means a local cache and a sync story.
- **No test target in the project file.** `RankingCore` is written to be testable and
  the API has its own tests (`pnpm --filter web test`), but there is no XCUITest target, so no
  automated test taps a single button.
## Backend and website (`apps/web`)

A Next.js app with the landing page, the privacy policy, the `/admin` dashboard, sign-in (Better Auth) and
the app's API (`/api/v1`). Background jobs run in a separate worker. The database schema, migrations and seed
are in `packages/db`. Conventions are in [AGENTS.md](AGENTS.md) §10, releases in §11, and push notifications in
[docs/PUSH_NOTIFICATIONS.md](docs/PUSH_NOTIFICATIONS.md).
