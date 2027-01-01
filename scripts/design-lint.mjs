#!/usr/bin/env node
// design-lint: finds the looks and wording that DESIGN.md rules out.
//
// ds-lint.sh checks where values come from. This one checks what they are used
// for: gradients, card shadows, capitals, sparkles, dots between facts, and so on.
//
// Usage: node scripts/design-lint.mjs [path ...]
// A line that has to stay carries `design-lint:allow <reason>` in a comment, on
// the same line or the one above. Exit status: 1 when anything is found.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_TARGETS = ['apps/ios/NomNom', 'apps/web/src/app', 'apps/web/src/components', 'apps/web/src/emails']
// Values and vendored code, not screens. components/ui is shadcn's own source.
const SKIP = /\/(Generated|node_modules|api|components\/ui)\/|\.test\.tsx?$/

const swift = ['.swift']
const web = ['.css', '.tsx', '.ts']
const all = [...swift, ...web]

// `on: 'text'` looks only inside strings and JSX text, so operators and code stay out of it.
const RULES = [
  { id: 'gradient', ext: swift, re: /\b(Linear|Radial|Angular|Elliptical|Mesh)Gradient\b/, instead: 'a flat surface from the tokens' },
  { id: 'gradient', ext: web, re: /(linear|radial|conic)-gradient\(|\bbg-(gradient|linear|radial|conic)-/, instead: 'a flat surface from the tokens' },
  { id: 'blur', ext: swift, re: /\.blur\(|\.glassEffect\(|\.(ultraThin|thin|regular|thick|ultraThick)Material\b/, instead: 'a flat surface; the system bars bring their own glass' },
  { id: 'blur', ext: web, re: /backdrop-filter|backdrop-blur|filter:\s*blur\(|\bblur-(sm|md|lg|xl|\dxl)\b/, instead: 'a flat surface' },
  { id: 'shadow', ext: swift, re: /\.(dsShadow|shadow)\(/, instead: '`panel` on `bg`; only what floats over content has a shadow' },
  { id: 'shadow', ext: web, re: /box-shadow:\s*(?!none)|drop-shadow|\bshadow-(2?xs|sm|md|lg|xl|2xl)\b/, instead: 'a plain surface; only what floats over content has a shadow' },
  { id: 'capitals', ext: swift, re: /\.textCase\(\.uppercase\)|\.(tracking|kerning)\(/, instead: 'sentence case with normal letter spacing' },
  { id: 'capitals', ext: web, re: /text-transform:\s*uppercase|\buppercase\b(?=[^'"`]*['"`])|\btracking-wide(r|st)?\b/, instead: 'sentence case with normal letter spacing' },
  { id: 'side-stripe', ext: web, re: /\bborder-[lr]-[2-8]\b|border-(left|right):\s*[2-9]px/, instead: 'say it in words' },
  { id: 'ai-icon', ext: all, re: /["'.]?\b(sparkles?|wand\.and\.(stars|rays|sparkles)|apple\.intelligence)\b["']|<(Sparkles?|Wand2?|WandSparkles)\b/, instead: 'words that say what happens; no icon for AI' },
  { id: 'loop', ext: swift, re: /repeatForever/, instead: 'motion that answers something the person did' },
  { id: 'loop', ext: web, re: /animation:[^;]*\binfinite\b|\banimate-(pulse|bounce|ping)\b/, instead: 'motion that answers something the person did' },
  { id: 'dot-join', ext: all, on: 'text', re: /·|•|\\u\{00B7\}|&middot;/, instead: 'a comma, a full stop or two lines' },
  { id: 'dash', ext: all, on: 'text', re: /—|\\u\{2014\}|&mdash;/, instead: 'a comma, a colon or two sentences' },
  { id: 'emoji', ext: all, on: 'text', re: /\p{Extended_Pictographic}(?<![©®™↔↕])/u, instead: 'words' },
  { id: 'filler', ext: all, on: 'text', re: /\b(AI-powered|powered by AI|seamless(ly)?|effortless(ly)?|elevate your|unleash|supercharge|game-chang\w+|delightful|next-level|take .{1,20} to the next level)\b/i, instead: 'what it does, in plain words' },
]

function* walk(path) {
  if (statSync(path).isFile()) return yield path
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name)
    if (entry.isDirectory()) yield* walk(child)
    else yield child
  }
}

/** The line without its comments. `state.block` carries an open block comment to the next line. */
function stripComments(line, ext, state) {
  let out = ''
  let quote = null
  for (let i = 0; i < line.length; i++) {
    if (state.block) {
      if (line.startsWith('*/', i)) { state.block = false; i++ }
      continue
    }
    const c = line[i]
    if (quote) {
      out += c
      if (c === '\\') out += line[++i] ?? ''
      else if (c === quote) quote = null
      continue
    }
    if (line.startsWith('/*', i)) { state.block = true; i++; continue }
    // A // after a colon is a URL in JSX text.
    if (ext !== '.css' && line.startsWith('//', i) && line[i - 1] !== ':') break
    // An apostrophe between letters belongs to a word in JSX text.
    if (c === '"' || c === '`' || (c === "'" && ext !== '.swift' && !/\w/.test(line[i - 1] ?? ''))) quote = c
    out += c
  }
  return out
}

/** What a person can read on this line: strings, and in TSX the text between tags. */
function readable(code, ext) {
  const strings = code.match(/"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'/g) ?? []
  if (ext === '.swift' || ext === '.css') return strings.join('\n')
  return code
}

const args = process.argv.slice(2)
const targets = args.length ? args.map((p) => resolve(p)) : DEFAULT_TARGETS.map((p) => join(ROOT, p))
const hits = []
let files = 0

for (const file of targets.flatMap((target) => [...walk(target)]).sort()) {
  const ext = extname(file)
  if (!all.includes(ext) || SKIP.test(file)) continue
  files++
  const lines = readFileSync(file, 'utf8').split('\n')
  const state = { block: false }
  lines.forEach((line, index) => {
    const code = stripComments(line, ext, state)
    if (/design-lint:allow \S/.test(line) || /design-lint:allow \S/.test(lines[index - 1] ?? '')) return
    for (const rule of RULES) {
      if (rule.ext.includes(ext) && rule.re.test(rule.on === 'text' ? readable(code, ext) : code)) {
        hits.push(`${relative(ROOT, file)}:${index + 1}  ${rule.id}: ${line.trim().slice(0, 100)}\n    use ${rule.instead}`)
      }
    }
  })
}

if (hits.length) {
  console.log(hits.join('\n'))
  console.log(`\ndesign-lint: ${hits.length} found in ${files} files. See DESIGN.md.`)
  process.exit(1)
}
console.log(`design-lint: clean (${files} files)`)
