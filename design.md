# Design: Quiet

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
- A player is a plain circle with their letter; you are "You" in green. No portraits. Cities are flat drawings in code (`src/ui/city-art.ts`).

## The slider
- Left to fold, right to raise, press to play. Moving it never plays anything.
- It starts on Check or Call, so the usual decision is one press. Fold shows only when there is a bet to call.
- On a phone, once the knob is on a raise, Fold steps aside and the amount uses nearly the whole rail.
- Presses are ignored for 250ms after it appears or is let go. Calling all-in asks for a second press.
- Arithmetic in `src/ui/slider.ts` (tested), the control in `src/ui/Rail.tsx`. It works by touch, mouse, keyboard and screen reader.

## Light and dark
- Follows the system; Settings has System, Light, Dark. No other themes.

## Rules
- One clear action per screen, in green. The rest are quiet pills or text.
- More detail is one press away, never open by default.
- Results never cover the board or the cards.
- The end of a hand says who won and with what, in both views; the winning five cards are outlined in green and the rest step back.
- D, SB and BB are marked at the seats in Table view, and by your own chips in Hand view.
- Every player is visible in Table view, on a phone too.
- Things that can be pressed look pressable. No icon whose meaning isn't obvious.
- Few words, in plain English.
- Motion only explains (a card dealt, the knob moving), and stops with reduced motion.
- Check every change at 360, 390, 1194 and 1440 wide, light and dark.

## Picks
- 2026-12-31, whole app: B Quiet over A First Seat, C Broadcast, D Poster, E Tells, F Ink.
- 2027-01-01, players: a letter in a circle over the 3D portraits. Sunwoo: "just remove the 3d people profile. Just a letter or something".
