# HairiHosting design direction

Extracted from the live theme (`assets/hh-theme.css`, `dashboard/`), 2026-12-16. This records what the site already is, so new work stays consistent with it. Change this file first when the direction changes.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

## Identity

A small Malaysian hosting service run by a person, not a faceless cloud. The look is a printed stationery sheet: cream paper, deep indigo ink, hand-drawn botanical line art, and the occasional warm paint blob. It should feel friendly and handmade, never "neon tech".

Audience: students, small businesses, and beginners in Malaysia who want an HTML site online quickly.

## Palette

| Role | Token | Value | Use |
|---|---|---|---|
| Canvas | `--t-paper` | `#fbf9f6` | Page background |
| Surface | `--t-white` | `#ffffff` | Cards, documents |
| Ink / structure | `--t-indigo` | `#234386` | Headings, primary buttons, links, borders that matter |
| Ink hover | `--t-indigo-dk` | `#1b3570` | Primary button hover |
| Body text | `--t-ink` | `#000000` | Body copy |
| Muted text | `--t-muted` | `#5b5b5b` | Secondary text (6.5:1 on paper) |
| Accent (fill only) | `--t-honey` | `#ffc400` | Blobs, highlights, selection. Never as text |
| Accent (marks) | `--t-orange` | `#ed7328` | List markers, outline-button borders. Not for small text: 2.96:1 on white fails AA |
| Support | `--t-sage` `#a2d3a6`, `--t-sky` `#6aa8dc` | | Second blob, line art only |
| Status | `--t-red` `#b42318`, `--t-green` `#2e7d4f` | | Errors, success |

Core: paper + indigo + black. Accent: honey/orange, used at one moment per screen. Sage and sky stay inside decoration.

## Typography

- Display: Bebas Neue, uppercase, for H1/H2 only. The poster headline is the brand voice.
- Script: Caveat, for one short line of handwriting per screen (a subtitle), never body text or anything longer than two lines.
- Label: Jost, uppercase with tracking, for form labels and small navigation. Keep tracking at or below `.14em`; the `.2em` to `.27em` eyebrows read as template.
- Body: Inter, chosen for legibility at small sizes on low-end phones.
- Mono: JetBrains Mono, only for code, tokens and commands.

## Shape, depth, decoration

- Radius: 8px for cards and inputs, pill (32px) for buttons and tabs only.
- Borders: 1px black on inputs and structural lines; that hairline is part of the printed look.
- Shadow: `--t-shadow` for documents, `--t-shadow-lg` for the one card that matters on a screen.
- Motif: botanical sprig line art at the page edges, plus paint blobs. Cap: one blob pair per screen, attached to the focal card.
- No glow, no glass except the sticky top bar, no gradients, no dark theme (the product is light-only by choice: cream paper is the identity).

## Motion

Hover and focus transitions only. No looping animation except loaders. Respect `prefers-reduced-motion`.

## Imagery

Real screenshots of HairiHosting (dashboard, a published site on a phone) over stock art. Promo banners uploaded through Admin should use the paper/indigo palette; neon server-rack stock art clashes with the identity.
