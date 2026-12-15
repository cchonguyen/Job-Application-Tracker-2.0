# Job Application Tracker — Design System Profile

Project profile adopting Harness UI (`.harness/design-system/tokens.css`, `bundle.css`, `README.md`, `adopting.md`, `voice.md`, `principles.md`).

## Identity & Tokens

- **Accent:** cyan, kept from before the playbook (`cyan` default accent, set through the kit's legacy `neon-cyan` alias, `#0b7285` light / `#4fd8eb` dark, `oklch(50.3% 0.095 210.8)` at step 600). It keeps this app visually distinct from Concert Tracker (violet). Neon itself is only a spotlight, at most two pieces per page.
- **Secondary accent overrides:** The user theme picker retains `emerald`, `amber`, `rose`, and `indigo` as optional personal overrides.
- **Theme mode:** Light, dark, and system (`light`, `dark`, `system`), defaulting to `dark` (design playbook, 2026-12-07) while resolving `system` via `prefers-color-scheme` and setting both `data-mode` and `data-theme` on `<html>`. No `theme-lock`.
- **Density:** `comfortable` (`body` / `14px`–`15px`) with `compact` spreadsheet cells (`32px`) for dense pipeline scanning.
- **Font display:** `Space Grotesk` (500, 600, 700 via Google Fonts, `--font-display`) for headings, titles, and `CompanyLogo` monogram fallbacks; system sans for dense spreadsheet body and mono for labels.
- **Voice warmth:** `Plain` — capable, specific, honest, no exclamation marks or celebrations.

## Playbook departures and choices (2026-12-07)

- **Colour identity kept.** The playbook proposed a Teal family; Charlie asked refreshes to keep each app's existing colours, so the cyan accent, the accent picker and the status hues stay as they were.
- **Shape:** square. Cards, panels and modals radius 0; controls and tags 2 px. Set once in the `@theme` radius scale in `src/index.css`.
- **Fills:** soft solid status tags and notices, no same-hue hairline outlines.
- **Motion:** 160 to 200 ms with a small settle, light press spring on buttons only, one global reduced-motion guard.
- **Anchor:** company logos (`CompanyLogo`) lead every row, card and detail header, with a monogram fallback.
- **Density:** Compact is the default spreadsheet view; the Compact/Full toggle stays in the toolbar.

## App States (`src/lib/statusMeta.ts`)

Every status pill, badge, icon, and border accent reads from `STATUS_META` and `STATUS_ORDER`:

| Status | Label | Lucide Icon | Tone |
| --- | --- | --- | --- |
| `Accepted` | Accepted | `CheckCircle2` | `good` (`teal` — closed won) |
| `Offer` | Offer | `Award` | `purple` (milestone offer) |
| `Interviewing` | Interviewing | `Calendar` | `blue` (active progress) |
| `Applied` | Applied | `Send` | `amber` (active pending) |
| `Saved` | Saved | `Bookmark` | `neutral` (`slate` — bookmarked) |
| `Rejected` | Rejected | `XCircle` | `bad` (`rose` — closed lost) |
| `Declined` | Declined | `Ban` | `neutral` (`stone` — closed declined) |
