# Decisions

- TODO: confirm date. Client-side only, no backend, no LLM. Reason: static deploy on GitHub Pages (README).
- TODO: confirm date. GTO strategy is trained offline and shipped as static JSON. Reason: nothing may solve at runtime in the browser.
- 2026-09-25 One bot kind (PsychBot + solved strategy); simpler bots retired. Reason: `docs/combined-bot.md`.
- 2026-12-31 The interface has two looks, chosen in Settings: Quiet (B) with plain drawn faces, in light and dark, and First Seat (A) with 3D people (sunwoo). Classic and Realistic are removed. Reason: picked out of six directions, `docs/picks/2026-12-30-new-design/`, rules in `design.md`. Replaces "Quiet only" of the same day.
- 2026-12-31 PROPOSED: Quiet stays the look a new player starts with. First Seat has one set of colours, no light version, and the home game's table keeps Quiet's layout in First Seat's colours for now.
- 2026-12-31 PROPOSED: the Quick Play / Career / Home Game switch is gone; Home lists World Tour, Quick Play, Cash game and Home game. The saved `poker.mode` is ignored. Reason: one screen less before a hand.
- 2026-12-31 PROPOSED: saved looks from the old themes are ignored, so everyone starts on the system's light or dark. Reason: the old save always held a mode, even when nobody had chosen one.
- 2026-12-31 PROPOSED: calling all-in needs a second press, raising all-in needs the slider at its far end. Reason: hard to do by accident.
- 2026-12-31 PROPOSED: a player who busts out of a tournament finishes in the place they went out in, even if they watch on. Reason: watching could move them up into the money.
- 2026-12-31 PROPOSED: the table shows plain chip counts; money screens show `$`.
- 2026-12-31 PROPOSED: the touch shortcuts (swipe up to fold, double-tap to check or call) are gone. Reason: the slider does both in one movement, and a stray swipe could fold.
- 2026-12-31 PROPOSED: blinds, tournament level, players left and everyone's position are in the table menu, not on the table. A rise in the blinds is said when it happens, and the end of a hand says who gets paid when one more player has to go out. Reason: Quiet shows one decision.
- 2026-12-30 Games have to end, so the blinds rise at every level on the tour and in quick play (sunwoo). PROPOSED numbers: 50, 75 or 100 big blinds to start, 6, 8 or 10 hands a level. Reason: `docs/decisions/2026-12-30-blinds.md`.

## Proposed (2026-12-30, made while sunwoo was away; not settled until they say so)
- One table blueprint for three to six dealt in, whole hand, trained offline by external-sampling MCCFR over a coarse summary of the situation (`src/gto/holdem/table-*.ts`, one 0.9 MB file). Reason: the bots had nothing but instinct in those spots, and instinct played 55-68% of hands there. This lifts the earlier "no multiway solve after the flop" line in `docs/PROGRESS.md`: no distance from equilibrium is claimed, only results at the table.
- Order of the solved sources with three or more dealt in: the table blueprint, then the older preflop trees. Reason: in 1,200 / 600 / 600 duplicate sessions at 100 / 40 / 15 big blinds the table was +2.0 ± 1.4, +1.6 ± 1.3 and −0.4 ± 0.8 bb/100 against the trees-first order, and it plays 23% of hands where the trees play 29%. Not conclusive alone; no depth measured clearly worse.
- A city's `discipline` is the share of the way from the character's own discipline to 1, not an addition with a cap. Reason: characters stay in order in every city instead of piling up at the cap.
- Casual `habits` per city, full in Lisbon and none in Sydney: seeing cards too cheaply, dread of raising (scaled by the character's loss aversion) and of bets over the pot. Reason: early cities have to lose to a careful beginner by human mistakes, not by random moves. Quick play and cash tables have none.
- A solved all-in of more than four times the pot and more than 20 big blinds is played as the ordinary raise. Reason: the solves have few raise sizes and an all-in, so they sometimes shove 100 big blinds over a small raise, which looks absurd and wins little.
- Training for the table blueprint allows a bet of one and a half pots after the flop in 30% of hands; the bots still don't make that bet themselves. Reason: without it there was no answer to anyone who overbets, and instinct called too much there (new against old Sydney bots: −3 before, +23 ± 7 bb/100 after, tuning deals).
- The climb: discipline 0 to .96 and habits 1 to 0 over the nine cities, one extra level of reasoning in Singapore and two in the last two cities. Reason: *ABC*'s result has to fall gradually; an earlier curve turned it negative already in the fifth city.
- Today's bots are frozen in `scripts/baseline-bot/` as the yardstick for six-handed duplicate matches. Reason: "better" needs a fixed opponent; delete it when a newer yardstick replaces it.
