# Design

How Nom Nom should look and sound, and how to change it. Read this before you touch a screen, in the app, on the website or in the admin. `design-system/` says which components and values exist; this file says when to use them, and when to leave them out. `scripts/design-lint.mjs` checks what a script can check. The rest is up to you.

## The idea

People open Nom Nom at the table or in the kitchen, with a plate in front of them. The food is the interesting part. The app says what was cooked, who liked it and what to cook next, and stays out of the way.

- **The food is the picture.** Photos of meals bring the warmth and the colour. Nothing else on the screen competes with them: no illustrations, patterns or tinted headers.
- **Every colour has one job.** Pine is the action you can take. The reaction colours are a taste score. Violet is Nom Nom Pro. Red is deleting or leaving. Everything else is ink, grey and paper. A colour used for looks stops meaning anything.
- **Type does the work.** Newsreader for the names of things and for scores, the system font for the rest. Size and space show what matters, not boxes, labels or capitals.
- **Scores are the product.** The score out of 100 is why people came, so it stays large and plain. Nothing else gets a number to look important.

## Remove first

Before you add anything, try to take something away. Every element has to answer yes to one of these:

1. Does the person need it to decide or do something here?
2. Does it keep us honest: what it costs, what a suggestion is based on, who can see it?

If not, it goes. When two screens show the same thing, one of them stops.

- One main button on a screen.
- No text that explains what the title already says, and no name repeated on every row when the title has said it.
- Space separates things before a line does, and a line before a box. Never a box in a box.
- Never remove, hide or make smaller: prices and terms, what is private or shared, delete and leave, error messages, or an accessibility label.

## Never

These are what a model draws when nobody has decided. They are out, also when they look good. Each has a reason, so you can judge the case this list missed.

| Out | Why | Instead |
| --- | --- | --- |
| Gradients, glows, blurs and glass | They fill a space nobody had anything to put in | A flat surface from the tokens. The bars and controls of the system bring their own glass |
| Shadows on cards and buttons | When everything floats, nothing is in front | `panel` on `bg`. Only what really floats has a shadow: a menu, a tooltip, a control on top of a photo |
| Coloured cards or headers, a stripe along one side of a card | Colour without a meaning | A plain card. `pro-soft` is the exception, because violet means Pro |
| Everything in a card, or a row of three cards that look the same | It says that all things matter equally | One list, or text with space around it. Let the most important thing be bigger |
| A small label over a heading | The reader has to pass it to get to the title | Start with the title. Put context under it, as a normal line |
| Words in capitals, spread-out letters | Slow to read, and it shouts. Apple's own section headers stopped using them | Sentence case |
| "Word — fragment", or dots between facts | A list that nobody wrote as a sentence | A comma, a full stop, or two lines |
| Sparkles, a wand, "AI-powered", a badge that says AI | People don't agree on what the icon means, and how it's made isn't a benefit | Say what it does: "Recipe suggestions" |
| An icon beside a title for decoration, an arrow after a link | One more thing to look at | An icon is a button's meaning, or a state such as done |
| Emoji | They look different everywhere and set the tone for you | Words, scores and the reaction colours |
| A badge on every row | A status that is always there says nothing | A badge for the exception only |
| Numbers that count up, statistics without a source | They look like proof and aren't | One true sentence |
| Things that fade or slide in as you scroll | The reader waits for the page | Show it |
| A new row that scrolls sideways | It hides content | A list. `RecipeShelf`, `PhotoStrip` and `Timeline` are the only ones |
| Notes to ourselves in the interface | The reader doesn't care how it's built | What it means for them |

**Don't swap one default for another.** Banning purple gradients gets you cream paper and a warm serif, and banning that gets you black with one neon colour. Our cool greys, Pine and Newsreader were chosen for this app. Keep to them, and don't add a second look beside them.

Three things look like exceptions and aren't decoration: the scrim that keeps text readable on a photo (`PhotoScrim`), the sweep in `Skeleton` that shows something is loading, and the shadow on a control that floats over content.

## Words

Neutral, clear and short, in that order.

- **Say what is.** Don't praise, sell or cheer. No "effortless", "seamless", "elevate", "unlock the power", "journey", "never miss a thing".
- **Clear before short.** A text has to make sense on its own.
- **A button says what you do**, in one to five words: "Log a meal", "Rate this meal".
- **Be specific.** "Anna and Joel haven't rated yet" is better than "Waiting for feedback". If a heading would fit any other app, rewrite it.
- Everyday words. One idea in a sentence. No exclamation marks.

| Bad | Why | Good |
| --- | --- | --- |
| AI-powered flavor profiles | How it's made, and nobody knows what it is | What each person likes and doesn't |
| Household recommendation engine | Our word for it | Picks recipes your household is likely to enjoy |
| Much better with Pro | Sells, and says nothing | What Pro adds |
| You're Invited! | Cheers | Anna invited you to The Friday Feast Club |
| Stay in the loop | An idiom | Get told when someone rates your meal |
| Thai · 30 min · Easy | A list of tags | Thai, 30 min, easy |

## Every state

A screen isn't finished when it looks good with perfect data. Draw all of these:

- **Empty**: what is missing, and the one thing to do about it (`EmptyState`).
- **Loading**: the shape of what is coming (`Skeleton`).
- **Error**: what happened and what to do.
- **A lot and a little**: a very long recipe name, one member, forty members, no photo.

## How to make a screen

1. Say in one sentence what the person came to do. If you can't, ask.
2. Build it from the components in `design-system/`. If one is missing, add it there first (`AGENTS.md` §0).
3. Take every value from the tokens.
4. Remove one more thing.
5. Look at it, twice. First name every element and say why it is there; what has no reason goes. Then compare it with the table above.
6. Check light and dark, the normal text size and `accessibility-large`. Text may not be cut off, and everything to tap is at least 44 points.
7. Show a picture before and after. A check that passes doesn't mean that it looks good.

When code and this file disagree, this file is right. Don't copy the old code next to it.

## The check

`pnpm design:lint` reads the Swift, CSS and TSX, and also runs `ds-lint.sh` and `ds-coverage.sh`. CI runs all three. Fix the screen, not the check. A line that has to stay ends in `design-lint:allow <reason>` as a comment, on the same line or the one above.

## Where this comes from

The rules started in Camic Care's `DESIGN.md` and were extended with:

- Apple, [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass): section headers in sentence case, fewer custom backgrounds.
- Nielsen Norman Group, [The sparkles icon problem](https://www.nngroup.com/articles/ai-sparkles-icon-problem/).
- Supercharge, [60 signs of AI slop in UI design](https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design).
- Yage, [LLM UI smells](https://yage.ai/share/llm-ui-smells-two-step-audit-en-20261212.html): the two passes, a reason with each rule, and the second default behind the first.
- Kosta Canatselis, [Spot the slop](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c): specific headings and missing states.
- Anthropic, [Improving frontend design through skills](https://claude.com/blog/improving-frontend-design-through-skills): say what to avoid and what to do instead.
