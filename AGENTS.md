# Nom Nom — Agent Guidelines & File/Folder Structure Rules

These instructions define how the Nom Nom codebase is structured and the rules to prevent files from growing bloated and unmaintainable.

---

## 0. Design System First (read before any UI work)

Nom Nom has its own design system. It is the spec for every pixel in the iOS app.

- **Source of truth**: the artifact at https://claude.ai/artifact/4jeEJ91V5eRxpDn8NtqNgK, vendored at `design-system/` (version in `design-system/VERSION`). The design system is ours and meant to change: edit the **artifact**, then re-vendor. The vendored copy is a snapshot, so never hand-edit it (the next re-vendor would overwrite the edit and the repo would drift from the spec).
- **What to read, in order**:
  1. `design-system/README.md`: voice, colour roles, scales, typography, imagery, composition rules.
  2. `design-system/components/<Name>/README.md` for every component you touch or compose. Read it before writing the Swift.
  3. `apps/ios/NomNom/Core/Design/README.md` (how tokens reach Swift) and its "Platform notes" (the few values iOS has to draw that the spec leaves open).
- **Precedence when the spec disagrees with itself**: component README > root README > `bundle.css` > `index.d.ts` / `api/`. Do not work around it in Swift: fix the README in the artifact so spec and app agree.
- **The Swift side**: each DS component has one Swift counterpart in `Core/Components/` with the same name (`ListRow` ↔ `ListRow.swift`, `BottomSheet` ↔ `SheetBody` / `SheetCard` / `SheetHero` / `.dsSheet()`, `Section` ↔ `DSSection`, `Toggle` ↔ `AppToggle`, `Text` ↔ `.textStyle(...)`). Use it; never build a second version.

### Building UI: the lookup

Before writing any view, card, row, sheet or control:

1. **Find the DS component.** `ls design-system/components/`. If one fits, use its Swift counterpart with the axes its README defines. Do not add props, variants or sizes the README doesn't name.
2. **Compose before inventing.** If no single component fits, build the view from DS components (Card + ListRow + Badge, …). Most features are exactly this.
3. **No equivalent? Add it to the design system, then build it.** If the UI needs a pattern the DS does not define (a new component, variant, state or layout rule), the design system gets it first. There is no local exception list and no interim folder:
   - Update the artifact (https://claude.ai/artifact/4jeEJ91V5eRxpDn8NtqNgK) following its `SKILL.md`: the component README (what it is built from, what the consumer provides, rules), a `preview.html`, the reference implementation in `components/bundle.js` + `bundle.css`, and the props in `components/index.d.ts`. Read the live files right before writing: other people edit it too.
   - Re-vendor into `design-system/`, bump `VERSION`, regenerate tokens (`Core/Design/README.md` → "Updating the design system").
   - Build the Swift counterpart in `Core/Components/<layer>/` under the same name, from DS primitives and tokens only.
   - **Tell the user in your reply**: the component you added to the design system, and why nothing existing fit.
4. **A value the DS doesn't give** → add a token to the artifact's `tokens.json` and regenerate. A value that exists only because iOS draws it (a system sheet's dimming, a spring) goes in `Core/Design/README.md` → "Platform notes", plus `// ds-lint:allow <reason>` on the line.

### Checks (run after any UI change)

```bash
scripts/ds-lint.sh        # invented values (sizes, colours, radii, opacities…)
scripts/ds-coverage.sh    # components with no design-system equivalent
```

Both must be clean. `ds-coverage.sh` errors on any `Core/Components` file that maps to no `design-system/components/<Name>` (`Foundations/` and `*Gallery.swift` are exempt; the script's `ALIASES` list maps a Swift name onto the DS component whose README covers it, e.g. `NoteEditor` onto `NoteField`). It warns on any feature view that calls no DS component (`// ds-coverage: delegates` for a view that only dispatches, `// ds-coverage: platform` for a wrapper around a system control). Fix the cause, usually by adding the pattern to the design system; do not just silence it.

### When the design system is updated

Follow `Core/Design/README.md` → "Updating the design system": re-vendor, bump `VERSION`, regenerate tokens, run both checks, re-read changed component READMEs against `Core/Components`.

---

## 1. Directory & Folder Architecture

This is a pnpm/Turborepo monorepo. Three apps under `apps/`, shared configs under `packages/`.
Every `NomNom/...` path elsewhere in this doc is shorthand for `apps/ios/NomNom/...`.

```
design-system/          # Vendored snapshot of the design system artifact (see VERSION). Change the artifact, then re-vendor.
│                         README.md (rules), tokens.json (every value), components/<Name>/README.md
├── components/         # One README per component + bundle.css / index.d.ts (reference implementation)
scripts/
├── ds-tokens-swift.py  # tokens.json -> apps/ios/NomNom/Core/Design/Generated/DSTokens.generated.swift
├── ds-lint.sh          # Fails on invented values in Core/ and Features/. Must be clean.
└── ds-coverage.sh      # Fails on Core components with no design-system equivalent. Must be clean.
apps/
├── ios/NomNom/         # SwiftUI app
│   ├── App/            # App lifecycle, root navigation (RootTabView, RootView, NomNomApp)
│   ├── Features/       # Vertical slices: Auth, Diary, Insights, Notifications, Parties,
│   │   │                 Recipes, Settings, Suggestions (Engine only)
│   │   ├── Components/ # Feature-specific subviews, cards, sheets, pickers
│   │   ├── Views/      # Screen-level views
│   │   └── Engine/     # Feature-specific non-UI logic where present (e.g. Suggestions/, Recipes/)
│   ├── Core/           # Shared, feature-agnostic code
│   │   ├── Components/ # Design system components, in layers (see §7):
│   │   │   ├── Foundations/ # Axes and paint (DSAxes), preview host, camera/photo plumbing
│   │   │   ├── Primitives/  # AppButton, AppButtonLabel, Badge, Avatar, Bar, ScoreValue,
│   │   │   │                  SectionHeader, AppToggle, Input, TextArea
│   │   │   ├── Layout/      # Card, DSSection, SectionCard, ScreenHeader, SwipeableListCard
│   │   │   ├── Composites/  # ListRow, EmptyState, Skeleton, Facts, ScoreCard, PhotoCard, PhotoStrip,
│   │   │   │                  RatingList, Timeline, RecipeCard, RecipeLinkCard, RecipeShelf,
│   │   │   │                  PartyCard, SegmentedBar, ValueStepper, LabeledPhotoCard,
│   │   │   │                  TasteScoreSelector, ProMark/ProCard/ProGate/ProView (Pro),
│   │   │   │                  SheetBody/SheetCard/SheetHero (BottomSheet)
│   │   ├── Design/     # DS+*.swift token aliases, Generated/ (never hand-edit), README.md (incl. platform notes)
│   │   ├── Extensions/ # Foundation & SwiftUI extensions, sheet/navigation modifiers (.editorSheet)
│   │   ├── Forms/      # The editor model: SheetForm protocol + FormSession (see §5)
│   │   ├── Fonts/      # Bundled Newsreader cuts (registered via INFOPLIST_KEY_UIAppFonts)
│   │   └── Parsing/    # Parsers, formatters, text helpers
│   ├── Domain/         # Models and entities (Meal, Recipe, Party, Profile, Reaction, HealthIndex, etc.) — NO UI code
│   │   └── Forms/      # SheetForm values edit sheets work on (RecipeForm, PartyForm, NoteForm, …)
│   └── Services/       # Backend, networking, data store
│       ├── FoodStore/  # FoodStore split into domain extensions (FoodStore+Meals, +Recipes, +Parties, etc.)
│       ├── API/        # APIClient (bearer token, /api/v1), TokenStore (keychain), uploads, PhotoCache
│       └── Billing/    # RevenueCat / subscription config
├── web/                # Next.js app — marketing site, privacy/support pages, and /admin dashboard
└── supabase/           # Legacy backend (Supabase), serves the current TestFlight build until the cutover, then deleted
packages/
├── db/                 # @nom-nom/db: Prisma schema, migrations, seed (reference data + dev fixtures), client
├── eslint-config/
└── typescript-config/
docker-compose.yml      # Local Postgres (pgvector/pgvector:pg17) and SeaweedFS (S3 photo storage) for packages/db and apps/web: `pnpm db:up`
```

---

## 2. File Sizing & Anti-Bloat Rules

To keep the codebase maintainable and readable:

1. **Target File Size (< 200–250 lines)**:
   - Strive to keep all Swift files under **200 lines**.
   - Any file approaching or exceeding **250–300 lines** MUST be broken down.

2. **One Primary View/Type Per File**:
   - Do not bundle multiple substantial views, models, or sheets into one file.
   - Small private sub-renderers are acceptable only if trivial (< 20 lines). Anything larger must be extracted into a dedicated component file.

3. **Proactive Decomposition**:
   - **Do NOT** expand an existing large view by appending `@ViewBuilder private func ...` or embedding inline modal sheets.
   - When introducing a new visual section, modal sheet, header card, or complex interactive element, **create a new file in `Components/` immediately**.

4. **Sheet & Dialog Isolation**:
   - Every modal sheet, bottom sheet, or complex dialog must live in its own file under `Features/<Feature>/Components/` (or `Core/Components/` if shared across features).

5. **The design system is the only source of values**:
   - No font size, spacing, colour, radius, shadow, opacity, border width, duration or dimension is invented. Every value is a `DS.*` token or a `.textStyle(...)` step.
   - Tokens are generated from `design-system/tokens.json` by `scripts/ds-tokens-swift.py` into `Core/Design/Generated/`. **Never hand-edit `Generated/`** or the vendored `design-system/` snapshot (change the artifact); `Core/Design/DS+*.swift` only alias generated values. See `Core/Design/README.md`.
   - `scripts/ds-lint.sh` must be clean. A literal that has to stay ends in `// ds-lint:allow <reason>` quoting the README it came from.
   - Where the spec contradicts itself, the component README wins over older root-README prose; fix the README in the artifact.

---

## 3. Placement Decision Matrix

When creating or moving a file, use this decision tree:

| Item Type | Scope | Placement |
| :--- | :--- | :--- |
| **Screen / Route View** | Primary navigation target | `NomNom/Features/<Feature>/Views/<ScreenName>View.swift` |
| **Feature Section / Card / Sheet** | Used within one feature | `NomNom/Features/<Feature>/Components/<SectionName>.swift` |
| **Feature Logic / Scoring** | Non-UI algorithm or state engine | `NomNom/Features/<Feature>/Engine/` or `Models/` |
| **Design-system component** | Has a README in `design-system/components/` | `NomNom/Core/Components/<Foundations\|Primitives\|Layout\|Composites>/<Name>.swift` |
| **Pattern the DS lacks** | Used or usable across $\ge 2$ features | Add it to the design system first, then `NomNom/Core/Components/<layer>/<Name>.swift` (same name as the DS component) |
| **Design token alias** | A value from `tokens.json` | `NomNom/Core/Design/DS+<Family>.swift` (generated values in `Generated/`, never hand-edited) |
| **Extension / Utility** | General type extensions | `NomNom/Core/Extensions/<Type>+<Functionality>.swift` |
| **Data Entity / Value Type** | App-wide data model | `NomNom/Domain/<ModelName>.swift` |
| **Editor form value** | What an edit sheet edits (one per editable thing, shared by its sheets) | `NomNom/Domain/Forms/<Thing>Form.swift`, conforming to `SheetForm` |
| **Editor model plumbing** | Session, dismissal, save flow shared by every edit sheet | `NomNom/Core/Forms/` and `NomNom/Core/Extensions/View+EditorSheet.swift` |
| **Store Mutation / Query** | Domain-specific backend logic | `NomNom/Services/FoodStore/FoodStore+<Domain>.swift` |

---

## 4. `FoodStore` Extension Pattern

Never add new domain methods directly into `FoodStore.swift`.
- `FoodStore.swift` contains only core `@Observable` state declarations and shared initialization.
- Group all async actions, database calls, and domain-specific mutations into `FoodStore+<Domain>.swift` files (one per domain — `Meals`, `Recipes`, `RecipeAI`, `RecipeDiscovery`, `RecipeSafeBets`, `RecipeSteps`, `RecipeFavorites`, `Parties`, `PartyFollowing`, `PartyInvites`, `PartyScores`, `Ratings`, `Health`, `Insights`, `Notifications`, `Inbox`, `MealInviteReminders`, `TableExplanation`, `ScoreInsight`, `RecipeTweaks`, `PartyRecipeNotes`, `Categories`, `Eaters`, `Profile`, `Pro`, `Loading`, `Errors`, `Preview`).
- When adding a new domain concept, create a new `FoodStore+<NewDomain>.swift` extension file rather than growing an existing one or `FoodStore.swift` itself.

---

## 5. Modal Sheet Dismissal & Confirmation Convention (Apple HIG Aligned)

Every modal sheet is a design-system **BottomSheet** (`design-system/components/BottomSheet/README.md`): `.dsSheet()` on its root for the `sheet` ground, `radius-4xl` corners and the DS grabber, and `SheetBody { … }` for the content padding and gaps. The close button sits on `.topBarLeading` alone (a system `xmark` on the bar's white glass circle, drawn by the modifiers below); any primary action (`+`, `checkmark` to save, `Next`) sits on `.topBarTrailing`.

### A. Intent Matrix

| Sheet Type | Purpose & Examples | Leading Action (`.topBarLeading`) | Trailing Action (`.topBarTrailing`) | Swipe to dismiss | Modifier |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Commit / Form / Editor** | Inputs, edits, ratings, filters (`PartySettingsSheet`, `MealRecipeEditSheet`, `RecipeFilterSheet`, `CuisinePickerSheet`) | Close (asks first when changed) | Checkmark, or a spinner while saving; an unchanged edit just closes | Free while unchanged; asks "Discard changes?" once changed; blocked while saving | `.sheetCommitToolbar` |
| **Multi-step, first step** | `CreateRecipeSheet`, `RecipeEditSheet`, `CreatePartySheet` | Close (asks first when changed) | "Next", disabled until the step is valid | Free while unchanged; asks "Discard changes?" once changed; blocked while saving | `.sheetNextToolbar` |
| **Multi-step, middle step** | Pushed one-question steps (`RateStepView` in `RateMealSheet`); optional steps pin a `secondary ghost` "Skip" to the bottom | System back button | "Next" | Free while unchanged; asks "Discard changes?" once changed; blocked while saving | `.stepNextToolbar` |
| **Multi-step, later step** | Pushed last steps (`RateReviewStep`, `MealDetailsStepView`, `RecipeDetailsStepView`, `PartySetupStepView`) | System back button | Checkmark or spinner; interactive dismiss disabled while saving | Free while unchanged; asks "Discard changes?" once changed; blocked while saving | `.stepCommitToolbar` |
| **Media / Photo Viewer** | Full-screen photos with no state changes (`MediaViewerSheet`) | Close | *None* | Free | `.mediaViewerStyle()` |
| **Note editor** | Full-height edit of one multi-line note, opened by `NoteField` (`NoteEditorSheet`) | Close (asks first when changed) | Checkmark | Free while unchanged; asks "Discard changes?" once changed; blocked while saving | `.sheetCommitToolbar` |
| **Read-only sheet** | Explanations, insight sheets (`PartyMemberInsightSheet`) | Close | *None* | Free | `.sheetCloseToolbar()` |
| **Selection / Picker** | Choosing an item dismisses (`RecipePickerSheet`) | Close | Optional primary action | Free | `.sheetCancelToolbar()` |
| **Management / Overview** | Modal list overview (`PartyMembersSheet`) | Close | Optional primary action (`plus`) | Free | `.sheetOverviewToolbar` |

---

### B. The editor model (`Core/Forms/`, `Core/Extensions/View+EditorSheet.swift`)

**Every sheet with an edit state is a `FormSession` behind `.editorSheet`.** Never hand-write save tasks, `isSaving` flags, `didLoad` flags, error alerts, haptics or drag-to-dismiss gestures in a sheet.

1. **Form** (`Domain/Forms/`): the value being edited, a `SheetForm` (`Equatable` + `isValid`). One type per editable thing, shared by every sheet that edits it (`MealDraft`, `RecipeForm`, `PartyForm`, `RatingAnswers`, `RecipeFilterCriteria`, `CuisineSelection`, `NoteForm`).
2. **Session** (`FormSession<Form>`, `@State` on the sheet root): `form`, the `baseline` it opened with, `isDirty`, `canCommit`, `isSaving`, `error`, `load(_:)` (once, after async loads/prefills), `discard()`, `save(_:)` (haptics, `isSaving`, errors). `kind: .create` always commits; `.edit` closes without saving when nothing changed.
3. **Chrome**: `.editorSheet(session)` on the NavigationStack (in place of `.dsSheet()`) adds the BottomSheet, Mail-style dismissal, the error alert and `\.dismissSheet`; the session toolbars below read the rest.

The commit closure is the only per-sheet code. A persisting editor calls the store (`await store.updateParty(…); try store.throwIfFailed()`); a value editor writes back to its binding (`{ criteria = $0 }`) and always works on a copy. Pushed steps take `session` (or `$session.form`) and close the whole sheet through the toolbar or `\.dismissSheet`, never an `onDismiss` closure.

```swift
@State private var session = FormSession(PartyForm(party))

NavigationStack {
    SheetBody { /* fields bound to $session.form */ }
        .screenTitle("Edit Party", displayMode: .inline)
        .sheetCommitToolbar(session) { form in
            await store.updateParty(party, name: form.name, …)
            try store.throwIfFailed()
        }
}
.editorSheet(session)                        // or .editorSheet(session, detents: [.medium, .large])

.sheetNextToolbar(session, canProceed: session.form.isValid) { path.append(.details) }
.stepNextToolbar { path.append(.next) }      // middle steps commit nothing
.stepCommitToolbar(session) { form in … }    // last pushed step
.discardGuard(isDirty:isSaving:onDiscard:)   // non-form state only (RecipeScannerSheet)
```

The commit and "Next" toolbars only exist in their session form, and a debug build asserts when one has no `.editorSheet` above it.

### C. Sheets without edits (`NomNom/Core/Extensions/View+SheetToolbars.swift`)

Never hand-write sheet toolbars, grabbers or sheet padding. Sheets that edit nothing use `.dsSheet()` and:

```swift
.sheetCloseToolbar()                         // read-only sheets
.sheetCancelToolbar()                        // pickers
.sheetOverviewToolbar(primarySystemImage: "plus") { showingCreate = true }
.mediaViewerStyle()                          // photo viewers (dark chrome + close)
```

---

## 6. No Emojis & Strict Icon Minimalism

- **NEVER use emojis** for anything (UI elements, reactions, ratings, taste verdicts, member badges, food items, or status indicators).
- **Be very exclusive with icons**: Keep iconography minimal and intentional. Avoid scattering decorative SF Symbols across cards, rows, or buttons. Rely primarily on clean typography, precise labels, numbers, and curated colors. Use icons only when essential for unambiguous interaction (e.g., standard trailing toolbar checkmark, navigation back/chevron, camera/photo capture, close xmark on viewers).

---

## 7. Pattern Extrapolation & Composable Architecture

To prevent duplication and ensure high consistency:

1. **Extrapolate Repeated Patterns Immediately**:
   - Whenever a visual pattern, toolbar configuration, header presentation, navigation title style, or layout structure is repeated ($\ge 2$ times), **extrapolate it into a reusable component in `NomNom/Core/Components/` or a view modifier in `NomNom/Core/Extensions/`**.
   - Do NOT copy-paste styling modifiers, navigation bar attributes, or custom layout stacks across multiple views.

2. **Centralized Screen Navigation & Headers**:
   - Always use `.screenTitle(_ title: String, displayMode: NavigationBarItem.TitleDisplayMode = .large)` for screen/sheet titles.
   - Every screen and sheet opens with **one** `ScreenHeader(_:eyebrow:date:summary:avatar:avatarEdit:role:actions:)` (`design-system/components/ScreenHeader/README.md`). An editable avatar (camera badge, tap to take or pick a photo) is `avatarEdit: ScreenHeaderAvatarEdit(...)`, never a hand-built photo picker beside the header (Avatar README, "Edit mode"). It is centred only by an `avatar`, `role: .tabRoot` (Meals, Recipes, Parties, which also carry a one-sentence summary) or `role: .moment` (sign-in, onboarding, the Pro paywall); otherwise leading. The eyebrow is ONE item (a category or the parent it lives in, never a date, product or flow name); dates go in `date:`; actions are at most two `ScreenHeaderAction`s, `md`, label only, on one row. There is no meta, facts, badges, align or size.
   - Small facts about the subject (time, method, servings, rotation) are `Facts(_:layout:)` (`.grid` / `.strip`), `text-primary` only; wrap it in a `Card` where the screen wants a surface.
   - **Screen anatomy** (root README): chrome · ScreenHeader · PhotoStrip · Facts · primary content · sections · destructive and account actions, `DS.Spacing.block` apart. Photos never sit above the header.
   - Text is set only with `.textStyle(_:tone:weight:italic:numeric:lines:align:)` (`serifXs…serifXl`, `sansXs…sansXl`; weight `.semibold` is opt-in). Never `.font(.system(size:))`, a font name or a raw size.

3. **Compose from `Core/Components`, in layers**:
   - **Foundations**: `DSAxes` (`DSVariant` primary/secondary/destructive/pro/warning/reaction, `DSAppearance` solid/soft/outline/ghost/elevated, `DSPaint`), `NomNomPreview`, photo plumbing.
   - **Primitives**: `AppButton` / `AppButtonLabel`, `Badge` (`.verdict`, `.delta`, `.rotation`, `.pro`, `.recipeSummary`, `.rank`), `Avatar`, `Bar`, `ScoreValue`, `SectionHeader`, `AppToggle`, `Input`, `TextArea`.
   - **Layout**: `Card` (`layout: .block/.list`, `size`, `variant: .primary`, optional `action`), `DSSection` (label above content), `SectionCard` (label inside a card), `ScreenHeader`, `SwipeableListCard`.
   - **Composites**: `ListRow` (the one row: leading Avatar / PhotoCard `xs` / icon / rank, meta, value, trailing Badge / ScoreValue / AppButton / Toggle, chevron, unread), `EmptyState` (`screen` / `card` / `plain` / `row`), `Skeleton` (the one loading state: `list` / `card` / `text` / `row` bones in the content's shape, a caption for slow work; a spinner only inside a button the person pressed), `Facts`, `ScoreCard`, `PhotoCard` (owns the photo → cuisine → no-photo fallback), `PhotoStrip`, `RatingList`, `Timeline`, `RecipeCard`, `RecipeLinkCard`, `RecipeShelf`, `PartyCard`, `SegmentedBar`, `ValueStepper`, `LabeledPhotoCard`, `TasteScoreSelector`, the Pro language (`ProMark`, `ProCard`, `ProGate`, `.proView()`: a locked Pro block in a free view is a ProCard, a Pro-only screen is a ProView behind a ProGate), and the BottomSheet parts `SheetBody` / `SheetCard` / `SheetHero`.
   - Every list is `Card(layout: .list)` of `ListRow`s; never hand-draw dividers, capsules, avatars or thumbnails.
   - **One list, never split by state.** A set of the same kind of thing (members, raters, invitees, notifications) is ONE `Card(layout: .list)` under ONE section header. Never split it into "Rated / Not yet", "Unread / Read", "Active / Pending" or any other state-keyed sections, cards or sub-headers. State shows on the row: a trailing score, Badge or AppButton (Ask, Remind, Rate), the unread dot, a meta line. Order the one list by a stable key (people alphabetically by the name shown, time-based items newest first), never by state. Different kinds of thing (Members vs Profiles without an account, Your parties vs Suggested parties) may still be separate sections. A header count may report state ("5 of 6").
   - Each component follows its README in `design-system/components/<Name>/README.md`. Read it before changing the component.

4. **A pattern the DS lacks goes into the design system, never hand-rolled in Swift** (§0, "No equivalent?"). The DS has components for the less common patterns too: `ChoiceTile`, `TagToggle`, `NoteField` / `NoteEditor`, `PersonHeaderRow`, `ProLinkCard`, `PageMenu`, `TrendChart`, `MediaViewer`, `FieldGroup` / `ToggleCard` / `AccountActions`, `CodeField`, `DismissibleNotice`, `BrandMark`, `EditorialText`. Check `ls design-system/components/` before building anything.
   - **Multi-line text in a form is always `NoteField`** (a row that opens `NoteEditorSheet`, like Apple Maps' "Add a Note"); never an inline `TextArea`. Fields have no border: `soft` (borderless fill) standalone, `plain` inside a card.

---

---

## 8. Button System (`AppButton`) — Rules & Usage Matrix

**ALL** action buttons in screens, sheets, cards, section headers, row accessories, and empty states **MUST** use `AppButton` (`NomNom/Core/Components/Primitives/AppButton.swift`), spec `design-system/components/AppButton/README.md`. No exemptions for view-body buttons. Controls that bring their own tap handling (`PhotosPicker`, `ShareLink`, `Menu`, `NavigationLink`) use `AppButtonLabel` as their label with `.buttonStyle(AppPressableButtonStyle())`.

### A. Axes

```swift
AppButton("Rate this meal", size: .lg, fullWidth: true) { … }                 // primary solid
AppButton("Resend", appearance: .soft, size: .sm) { … }
AppButton("Reset filters", variant: .secondary, appearance: .ghost) { … }
AppButton("Delete meal", icon: "trash", variant: .destructive, appearance: .outline) { … }
AppButton("Next", icon: "arrow.right", iconPosition: .end, isLoading: isSaving) { … }
AppButton(icon: "chevron.left", accessibilityLabel: "Back", variant: .secondary, appearance: .elevated) { … }
```

1. **`variant`** (colour role, default `.primary`):
   - **`.primary`**: `solid` is the one main commitment on a screen ("Log a meal", "Rate this meal"); one per view. `soft` is for supporting branded actions ("Resend", "Join dinner party").
   - **`.secondary`**: alternatives and utilities ("Use a different address", "Reset filters", "Skip step").
   - **`.destructive`**: irreversible actions only ("Delete meal", "Leave party", "Sign out"). Prefer `outline` or `ghost`, and confirm with an alert.
   - **`.pro`**: Nom Nom Pro CTAs only ("Unlock with Pro").
   - `.reaction(r)` is used only inside TasteScoreSelector, never as an action.
2. **`appearance`** (visual weight, default `.solid`): `solid` = role fill + `on-{role}`; `soft` = `{role}-soft` + `{role}-text`; `outline` = clear + `{role}-text` + `border-hairline` `line-control`; `ghost` = `{role}-text` only; `elevated` = `panel` + `shadow-xs` + `text-primary`, for floating controls over content.
3. **`size`** (default `.md`): `xs`, `sm` and `md` are all 44pt tall and differ in type step (`sans-xs` / `sans-sm` / `sans-md`) and side padding; `lg` is 48pt (`sans-lg`) for full-width screen-bottom actions. **No button is smaller than 44 × 44.**
4. **Icon-only**: `AppButton(icon:accessibilityLabel:…)` takes no size. Every icon-only button is the same 44pt circle.
5. **Options**: `icon` (SF Symbol string, `.asset`, `.image`) + `iconPosition` `.start` / `.end`; `fullWidth`; `isLoading` (a spinner replaces the icon and the tap is dropped; the button is not disabled). Disable with `.disabled(_:)` (`opacity-50`).
6. **Fixed**: label always semibold, sentence case; shape always a capsule; press is `opacity-70` only (a button never scales). Icons only where they remove ambiguity (camera, trash, plus, back, close, forward arrow).

### B. Platform Exceptions (Native Constraints)

Only these specific system-level APIs are exempt from `AppButton`:
1. **Alerts & Dialogs (`alert`, `confirmationDialog`)**: Must use native `Button("Title", role: ...)` primitives required by SwiftUI.
2. **System Menus & Swipes (`swipeActions`, `contextMenu`, `Menu`)**: Must use native `Button` primitives required by iOS system menus.
3. **Top-bar controls** (sheet and screen toolbars): system `Button`s handled by the sheet modifiers in Section 5. Every one is a `text-primary` glyph on the native white glass circle via `.barItemStyle()`; never the `primary` tint, never an AppButton.

---

## 9. Native Tool Usage & Direct Execution Over Manual Workarounds

- **Always Use Native Agent Tools Directly**:
  - Use provided tools (`run_command`, `replace_file_content`, `write_to_file`, `view_file`, `grep_search`, `find_by_name`, etc.) to execute tasks directly rather than instructing the user to do them manually.
  - **No Ad-Hoc Scripts for Standard Operations**: Do NOT write temporary shell scripts, Python runner scripts, or throwaway scratch scripts to perform tasks that standard tools or direct shell commands handle cleanly.
  - **Direct File Editing & Creation**: Always perform edits with `replace_file_content` and create new files with `write_to_file` directly. Do not use shell redirection tricks (e.g., `cat << EOF`, `echo ... > file`, sed/awk scripts) or ask the user to manually copy-paste code changes.
  - **Execute via `run_command`**: When builds, tests, migrations, checks, or package commands need to be run, execute them via `run_command` directly rather than expecting the user to switch terminals and run them manually.

---
 
## 10. Database Migrations & Local Seeding Protocol

### Postgres + Prisma (`packages/db`, the new backend)

Nom Nom is moving off Supabase onto Coolify (Postgres, Prisma, Better Auth, API in `apps/web`). The schema in `packages/db/prisma/schema.prisma` is a fresh one: no Supabase data is carried over.

- **Local database**: `pnpm db:up` (Docker, port 5442, database `nomnom`), then `cp packages/db/env.example packages/db/.env`. `pnpm db:down` stops it.
- **Change the schema** in `schema.prisma`, then `pnpm db:migrate --name <what>` (creates and applies a migration). Commit the migration with the schema. Never edit an applied migration.
- **Naming**: models PascalCase, fields camelCase, tables and columns snake_case via `@@map` / `@map`. Ids are UUIDs (`@default(uuid(7)) @db.Uuid`). `updatedAt` is `@updatedAt`.
- **Two Prisma versions run side by side** while queries move from 7 to 8 (Prisma's [route-by-route guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql-incremental)). `prisma` is the Prisma 7 client, `db` the Prisma 8 one (`db.orm.public.<Model>`), on one connection pool. Write new queries with `db`; when you port old ones, port a whole route or module, never half a transaction. Better Auth stays on `prisma`: its adapter supports Prisma 7 at most.
- **Prisma 7 owns the migrations**: its CLI is `prisma7` (`prisma7.config.ts`), which the `db:*` scripts call. The `prisma` CLI is Prisma 8 and only emits the contract; never run `prisma db migrate`, `db update` or `db init`. After a schema change run `pnpm db:generate` for both clients.
- **Prisma 8 differences**: `@db.Date` reads as an ISO string, `Decimal` as `BigNumber` (`toJson` must learn it before a route returns one), database errors carry `sqlState` instead of a `P2xxx` code, and `updateFirst` returns `null` when nothing matched. The partial unique indexes are not in its contract (`packages/db/scripts/prisma8-schema.mjs`).
- **CHECK constraints** go by hand at the end of the migration's `migration.sql` (Prisma can't express them and ignores them when it diffs). Embeddings are `Unsupported("vector(1536)")` and searched with `$queryRaw`.
- **Seed**: `pnpm db:seed` loads the reference data every environment needs (categories, taxonomy terms, rating tags, default AI models) and is safe to re-run. `pnpm db:seed:dev` also loads the dev fixtures (`packages/db/prisma/seed/dev/*.json`) and refuses a non-local database.
- **Reset**: `pnpm db:reset` drops and re-creates the local database from the migrations; then run `pnpm db:seed:dev`.
- The Prisma CLI prints which database it targets on every run. Check that line before `db:migrate` or `db:reset`.
- CI (`ci.yml`) replays every migration from empty, fails if the schema and migrations disagree, seeds twice, and runs the web app's integration tests (`pnpm --filter web test`) against that database.
- **Sign-in is Better Auth** (`apps/web/src/lib/auth.ts`, endpoints under `/api/auth`): 6-digit email codes (Resend; logged locally), Sign in with Apple via the native ID token, bearer tokens for the iOS app, cookies for the web admin. Its hooks call `setUpNewAccount` (profile + claim invites) and `prepareUserDeletion` (party handover) in `packages/db/src/accounts.ts`. Admins are the `ADMIN_EMAILS` addresses (role `admin`); guard admin code with `requireAdmin` / `adminGuard` from `apps/web/src/lib/admin-auth.ts`. The App Store reviewer signs in with `REVIEWER_CODE` and is never an admin. Settings: `apps/web/env.example`.
- **Dev login**: `pnpm db:seed:dev` seeds test people and an admin (`admin@foodlog.test`), all `@foodlog.test`. `GET /api/dev/sign-in` lists them and `POST` signs one in without a code (`apps/web/src/server/dev/sign-in.ts`); it answers 404 unless the server runs as `next dev` on a local database. The web's bottom-right "Dev login" (`DevSwitcher`) and the iOS login screen's "Sign in as test user" (`DevSignInMenu`, Debug builds) use it.
- **The app's API is `/api/v1`** (route handlers in `apps/web/src/app/api/v1/`, logic in `apps/web/src/server/<module>/`). Wrap every handler in `route()` from `server/api/handler.ts` (sign-in required, errors as `{ error, code }`, rows sent snake_case like the database). Permissions are the where-builders in `server/api/access.ts` (the old RLS, ported); combine two with `AND: [a, b]`, never by spreading both. Use 404 for rows the caller may not see, 403 for rows they may see but not change. Clients never set owner ids, scores or timestamps. Side effects the old triggers had (notifications via `server/api/notify.ts`, party `updated_at`, invite linking) happen in the same transaction; background work goes through `enqueue` in `server/api/jobs.ts`. Each route has a colocated `*.test.ts` using `server/test/helpers.ts`; `pnpm --filter web test` needs `pnpm db:up`.
- **Nom Nom Pro is free while payments are off.** Two flags, both off, flipped together: `BillingConfig.paymentsEnabled` (iOS) and `PRO_PAYMENTS_ENABLED` (server). Off, the app never touches RevenueCat and "Unlock with Pro" opens `ProSignUpSheet`, which calls `POST /api/v1/me/pro`. Guard every `Purchases` call with the iOS flag (it traps when unconfigured). Turning payments on also means putting RevenueCat back in `/privacy` and setting `REVENUECAT_WEBHOOK_SECRET`. Free grants keep Pro until ended: `subscription_status = 'active' and revenuecat_app_user_id is null`.
- **Photos** are in one private S3 bucket (Hetzner Object Storage in production, SeaweedFS locally via `pnpm db:up`) under `<area>/<ownerId>/<file>`, uploaded with `POST /api/v1/files` and read through short-lived signed URLs (`server/api/storage.ts`, `file-access.ts`). Rows store keys; check them with `keysBelongTo`.
- **The iOS app talks only to `apps/web`** through `Services/API/` (`API.get/post/patch/put/delete`, `API.upload`, `PhotoCache`): Debug builds use `http://127.0.0.1:3060` (override with the scheme env var `NOMNOM_API_URL`), Release `https://www.nomnom.casa`. Sign-in is Better Auth's email code or Apple ID token; the bearer token lives in the keychain (`TokenStore`). Headless check of the store's write paths: sign in with curl, then launch with `-dev-token <token> -dev-selfcheck` (`Features/Auth/Dev/DevSelfCheck.swift`).
- **Background jobs** run on a worker (`apps/web/src/worker`, pg-boss queues in the app's Postgres, schema `pgboss`). `enqueue(name, data)` from `server/api/jobs.ts` queues one (tests only record it); each job is `run(data)` in `server/jobs/<name>.ts`, registered in `src/worker/handlers.ts` and `JOBS`. A job must do nothing when its row is gone and be safe to run twice. Run it locally with `pnpm --filter web dev:worker`; schedules (party insights, daily) are in `src/worker/index.ts`.

### Supabase (legacy, until the cutover)

- **STRICT LOCAL-ONLY SEEDING**:
  - **NEVER seed, reset, or run destructive test scripts against remote or production Supabase.**
  - Seed test data exists exclusively for local development in the Docker container (`supabase_db_nom-nom`).
  - Production / remote databases must ONLY receive safe schema migrations (`supabase db push` or clean migration scripts), NEVER test seeds or wipe scripts.

- **Automated Local Seed Script (`./scripts/seed.sh`)**:
  - **Do NOT manually engineer or split seed queries.**
  - To apply pending migrations and reseed local test data at any time, run:
    ```bash
    ./scripts/seed.sh
    ```
  - To completely reset and reseed local Postgres from scratch:
    ```bash
    ./scripts/seed.sh --reset
    ```

---

## 11. Branching & Releases

- **`main` is the only long-lived branch.** Start every branch with `git fetch origin && git switch -c <branch> origin/main` and open its PR into `main`. There are no `release/*` branches.
- **PRs are squash-merged, and the PR title is the commit on `main`.** It must be a Conventional Commit (`feat: …`, `fix(web): …`, `chore: …`); `pr-title.yml` (shared workflow in `simpel/workflows`) fails anything else. One PR per change.
- **Versions come from release-please** (`release.yml`, `release-please-config.json`, `.release-please-manifest.json`). Every push to `main` opens or updates a release PR that bumps the version and writes `CHANGELOG.md` from the commit titles; merging it tags `vX.Y.Z`. Never bump versions or edit `CHANGELOG.md` by hand.
- **No direct pushes** to `main`; the GitHub ruleset requires a PR.
- **CodeQL runs on every PR into `main` and on pushes to `main`.**
- **Releases deploy to Coolify.** Merging the release-please PR builds the image (`Dockerfile`: Next.js standalone + the worker bundle + Prisma CLI) to `ghcr.io/simpel/nom-nom:<sha>` and rolls it out with `simpel/workflows` `coolify-deploy.yml` to the one Docker Compose resource (`docker-compose.prod.yml`: `db`, `web`, `worker`, `backup`). `web` migrates and seeds the reference data on start (`docker-entrypoint.sh`); `worker` starts once web is healthy. Rollback: run Release by hand with a SHA. Coolify settings and env names live in simpel/infra (`coolify/apps/nom-nom.mjs`); add a new `${VAR}` there too. CI builds the image on every PR.
- **Only releases go to TestFlight.** `testflight.yml` runs when the release-please PR is merged and its GitHub release is published, never on other pushes. Never upload to Apple another way. It builds with Xcode 27 (`xcode-27` runner).
- **Merging to `main` deploys the backend to production** (`supabase-deploy.yml`, when `apps/supabase/migrations/**`, `apps/supabase/functions/**` or `apps/supabase/config.toml` changed): `supabase db push` first, then every Edge Function (`supabase functions deploy --use-api`, `verify_jwt` from `config.toml`). Needs repo secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`. Function secrets (`VERCEL_AI_GATEWAY`, `WEBHOOK_SECRET`, `APNS_*`) stay in the Supabase dashboard.
- **Supabase CI (migrations + RLS) runs on every PR into `main`** that changes `apps/supabase/**`. Still run `./scripts/seed.sh --reset` locally first.
- Superset workspaces start from `origin/main` unless another base was picked at creation (`--base-branch`). Setup fast-forwards a fresh branch to `origin/<base>`; a branch with its own commits is never moved.

### Superset workspaces (git worktrees)

`.superset/` holds setup, run and teardown. Know what each workspace owns and what it shares:

| Per workspace | Shared by every workspace |
| :--- | :--- |
| Web port: claimed once from 3060 up and kept in `.superset/.web-port` (`.superset/web-port.sh` prints it) | Local Supabase stack (`supabase_db_nom-nom`, ports 5434x) |
| `node_modules`, Xcode DerivedData (teardown deletes it) | The booted simulator and InjectionNext (`run.sh` stops another workspace's iOS session) |
| Env files: symlinks to the root checkout's, so edit them there | Signing files and `.claude/settings.local.json`: copied at setup, so re-run setup after changing them |

- **The database is shared, so its schema can be another branch's.** `run.sh` runs `scripts/db-drift.sh`, which lists migrations this branch has that aren't applied, and applied ones this branch lacks. Run it before trusting a schema-related bug, and fix with `./scripts/seed.sh` (apply missing) or `./scripts/seed.sh --reset` (drop the other branch's).
- Never hardcode the web port or the Supabase container name; read `.superset/.web-port` and `project_id` in `apps/supabase/config.toml`.

---

## 12. Summary Checklist Before Creating or Modifying Code

- [ ] Will this change cause the file to exceed ~200–250 lines? If yes, extract a component first.
- [ ] Is this new component or subview located in the correct `Components/` folder rather than inlined in a parent view?
- [ ] Are repeated UI structures or modifiers extrapolated into reusable composables?
- [ ] Is `NomNom/Domain/` kept clean of UI code and SwiftUI imports (unless raw type conformances require it)?
- [ ] Are store methods placed in the corresponding `FoodStore+<Domain>.swift` extension?
- [ ] Does every screen and sheet open with one `ScreenHeader` (no hand-built title stacks), follow the screen anatomy order (header before photos), and use `.screenTitle(...)` for navigation titles?
- [ ] Did you read `design-system/components/<Name>/README.md` for every component you touched or composed?
- [ ] Does every value come from a `DS.*` token or `.textStyle(...)`, and is `scripts/ds-lint.sh` clean?
- [ ] Is `scripts/ds-coverage.sh` clean? Did a pattern with no DS equivalent go into the design system first (artifact updated, re-vendored), and did you name it to the user?
- [ ] Is the view composed from `Core/Components` (Card, ListRow, EmptyState, …)? Is a pattern the DS lacks added to the design system, not hand-rolled?
- [ ] Is `Core/Design/Generated/` untouched (regenerated with `scripts/ds-tokens-swift.py` only)?
- [ ] Do modal sheets use `.dsSheet()`, `SheetBody` and one of the sheet toolbar modifiers (close on `.topBarLeading`, primary action on `.topBarTrailing`)?
- [ ] Is every sheet with an edit state a `FormSession` behind `.editorSheet`, with no hand-written save task, error alert or dismiss gesture?
- [ ] Are all action buttons in screens, sheets, cards, and sections using `AppButton` (or `AppButtonLabel` inside a picker, share link or menu) rather than raw `Button`?
- [ ] Are AppButton variants (`primary`, `secondary`, `destructive`, `pro`), appearances (`solid`, `soft`, `outline`, `ghost`, `elevated`) and sizes (`xs`, `sm`, `md`, `lg`) used according to Section 8?
- [ ] Are emojis completely avoided across all UI and data representations?
- [ ] Is iconography strictly minimal and purposeful rather than decorative?
- [ ] Are database seeds executed strictly against the local Docker instance via `./scripts/seed.sh`, never against production?
- [ ] Are native agent tools (`run_command`, `replace_file_content`, `write_to_file`, etc.) used directly instead of generating throwaway scripts or deferring actions manually?



