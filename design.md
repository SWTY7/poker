# Design: Quiet and First Seat

Two looks, chosen in Settings. This page describes Quiet; what First Seat does differently is at the end.

Your cards, the pot, one decision. Everything else waits until you ask for it.
The target is `docs/picks/2026-12-30-new-design/` (`b.png`, `screens/b_*.jpg`, `src/b.html`); what was built is in `docs/screens/quiet/`.
Tokens live in `src/styles/quiet.css`. Use the variables; don't write colours inline.

## Colour (light / dark)
- Page `--bg` #fbfbfa / #141517; text `--text` #15161a / #f2f2f0
- Second voice `--soft` #5c5e66 / #c3c4c9 and `--muted` #64666e / #a0a2a9
- Grooves and pills `--track` #ecebe8 / #25272b; lines `--line` #e2e1dc / #2e3035
- The one accent, green: fill `--green` #0b7a4b / #0f8354, as text `--green-text` #0b7a4b / #3fc488
- `--danger` #b3261e / #ff8a80 only for things that can't be undone
- Text is at least 4.5:1 on what it sits on, pills included.

## Type
- Inter variable, bundled (SIL Open Font License, `public/licenses/Inter-OFL.txt`). One family for everything.
- Body 17px, weight 500. One large line per screen, everything else body size or a little smaller.
- Tabular numerals for chips. Plain chip counts at the table; `$` only where the bankroll is involved.

## Spacing
- Page edge `--pad`: 40px, 20px under 700px, plus the phone's safe areas.
- Whitespace separates; a thin line where whitespace isn't enough. No boxes around groups.
- Anything you press is at least 44px.

## Cards and faces
- Ivory face, large rank, standard suit shapes, red and near-black, a thin edge, no pattern. Same card in light and dark.
- Portraits are plain flat drawings in code (`src/ui/Portrait.tsx`, who looks like what in `src/ui/cast.json`). Cities are flat drawings in code (`src/ui/city-art.ts`).

## The slider
- Left to fold, right to raise, press to play. Moving it never plays anything.
- It starts on Check or Call, so the usual decision is one press. Fold shows only when there is a bet to call.
- Presses are ignored for 250ms after it appears or is let go. Calling all-in asks for a second press.
- Arithmetic in `src/ui/slider.ts` (tested), the control in `src/ui/Rail.tsx`. It works by touch, mouse, keyboard and screen reader.

## Light and dark
- Quiet follows the system; Settings has System, Light, Dark. First Seat has one set of colours.

## Rules
- One clear action per screen, in green. The rest are quiet pills or text.
- More detail is one press away, never open by default.
- Results never cover the board or the cards.
- Every player is visible in Table view, on a phone too.
- Things that can be pressed look pressable. No icon whose meaning isn't obvious.
- Few words, in plain English.
- Motion only explains (a card dealt, the knob moving), and stops with reduced motion.
- Check every change at 360, 390, 1194 and 1440 wide, light and dark.

## First Seat
You sit at the table and the others sit around it. The target is `a.png` in the same picks folder.
- Colours in `src/styles/first-seat.css`, under `[data-look='first-seat']`: warm near-black, cream for the one clear action, brass for the raise. They replace Quiet's variables, so every other screen follows.
- The people and the rooms are pictures made for this app (`scripts/first-seat/`). The table, cards and chips are drawn live from `src/ui/first/plan.ts` (tested), so they fit any screen. Each city has its room.
- Fold and Call are buttons. The brass dial sets a raise and its middle plays it; turning never plays. All in asks for a second press.
- The end of a hand stays in the room: the winner's tag turns cream and one banner says who won.
- A folded person goes dark. On a phone the tag then shows only the name.
- All the rules above hold here too.

## Picks
- 2026-12-31, second look: A First Seat with 3D people, next to B Quiet with plain drawings (sunwoo).
- 2026-12-31, whole app: B Quiet over A First Seat, C Broadcast, D Poster, E Tells, F Ink.
