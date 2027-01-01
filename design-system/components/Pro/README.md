# Pro — ProMark, ProCard, ProView, ProGate

One language for everything that needs Nom Nom Pro. Violet appears nowhere else.

| Level | Use for | Look |
|---|---|---|
| **ProMark** | The end of a Pro card's title row; entry points (rows, link cards) | the word "Pro", `pro-text`, `sans-sm` semibold |
| **ProCard** | A Pro block inside a free view (rater reasons, health detail, Recommended) | `pro-soft`, `radius-3xl`, `spacing-5`, flat, `serif-sm` title with the ProMark at the end of its row |
| **ProView** | A whole Pro-only screen or sheet (Insights) | the ground is `pro-soft` (`--bg`, `--sheet`), plain `panel` cards on it, no mark |
| **ProGate** | A Pro-only view for someone without Pro | on the view's own ground, no card and no blur: title, one sentence, ≤4 checked benefits, Unlock with Pro, Not now |

## Entry points and pressable cards (from the app)

- **ProLinkCard** is the pressable card that leads to a Pro screen (Party detail "See insights"): ProCard's ground (`pro-soft`, `radius-3xl`, `spacing-5` padding) holding a `serif-sm` title with the ProMark beside it, a `sans-sm` secondary subtitle and a `pro-text` chevron.
- **`ProCard action`**: unlocked, the whole card is one button (press `opacity-70`) with the same `pro-text` chevron on the title row; locked, `action` is ignored. Use it when a card is both a preview and the way in (the meal score sheet's "Why it landed at"), so no separate "See the full breakdown" button is needed.
- **`teaser` is optional.** A block whose title already says what it holds ("Picked for …", "Safe bets for …") omits it and keeps "Unlock with Pro".
- **A Pro score** is ScoreCard `variant="pro"`, not a ProCard (see ScoreCard).

## Selling Pro instead of previewing it

Two locked Pro cards in a row (a recipe's party insights and health score) read as two purchases, and a card that shows a score while hiding its detail mixes display with hint. When two or more Pro blocks sit together without Pro, show **one short pitch**: a locked ProCard with **no children** and no scores.

- A `serif-sm` title that frames the gain ("Get more from every meal"), one `sans-md` secondary `teaser` that names what Pro brings ("Dinner party insights, health scores and more."), one **Unlock with Pro**.
- Name two or three concrete benefits and end on "and more"; never a list of scores or a half-shown number.
- With Pro the blocks are separate pressable cards again, each opening its own sheet.

## Rules
- **Locked says what is there, in words.** No blurred preview: a blur looks like something is broken, tells the person nothing about what they would get, and says it less clearly than one sentence. The content is not built, so nothing is loaded for someone who can't see it.
- Pro cards are flat. Violet already sets them apart; a shadow on top says it twice.
- One CTA wording: **Unlock with Pro** (`pro` solid, `lg`, full width, no icon).
- Cards inside a ProView don't repeat the mark (`mark={false}` on ProCard there, or use plain `Card`).
- Shelves inside a ProCard run edge to edge of the card automatically.

```jsx
<ProCard title="Why Anna scored it this way" sub="Based on Anna's 34 ratings">…</ProCard>
<ProCard locked title="Cooking for Anna" teaser="See what Anna rates highest…" onUnlock={buy}/>
<ProCard locked title="Get more from every meal" teaser="Dinner party insights, health scores and more." onUnlock={buy}/>
<ProView><h1>Insights</h1>…</ProView>
<ProGate title="Insights are part of Nom Nom Pro" benefits={[…]} onUnlock={buy} onDismiss={back}>{view}</ProGate>
```
