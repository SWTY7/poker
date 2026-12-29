# Decisions

- TODO: confirm date. Client-side only, no backend, no LLM. Reason: static deploy on GitHub Pages (README).
- TODO: confirm date. GTO strategy is trained offline and shipped as static JSON. Reason: nothing may solve at runtime in the browser.
- 2026-09-25 One bot kind (PsychBot + solved strategy); simpler bots retired. Reason: `docs/combined-bot.md`.

## Proposed (2026-12-30, made while sunwoo was away; not settled until they say so)
- One table blueprint for three to six dealt in, whole hand, trained offline by external-sampling MCCFR over a coarse summary of the situation (`src/gto/holdem/table-*.ts`, one 0.9 MB file). Reason: the bots had nothing but instinct in those spots, and instinct played 55-68% of hands there. This lifts the earlier "no multiway solve after the flop" line in `docs/PROGRESS.md`: no distance from equilibrium is claimed, only results at the table.
- Order of the solved sources with three or more dealt in: the table blueprint, then the older preflop trees. Reason: in 1,200 / 600 / 600 duplicate sessions at 100 / 40 / 15 big blinds the table was +2.0 ± 1.4, +1.6 ± 1.3 and −0.4 ± 0.8 bb/100 against the trees-first order, and it plays 23% of hands where the trees play 29%. Not conclusive alone; no depth measured clearly worse.
- A city's `discipline` is the share of the way from the character's own discipline to 1, not an addition with a cap. Reason: characters stay in order in every city instead of piling up at the cap.
- Casual `habits` per city, full in Lisbon and none in Sydney: seeing cards too cheaply, dread of raising (scaled by the character's loss aversion) and of bets over the pot. Reason: early cities have to lose to a careful beginner by human mistakes, not by random moves. Quick play and cash tables have none.
- A solved all-in of more than four times the pot and more than 20 big blinds is played as the ordinary raise. Reason: the solves have few raise sizes and an all-in, so they sometimes shove 100 big blinds over a small raise, which looks absurd and wins little.
- Today's bots are frozen in `scripts/baseline-bot/` as the yardstick for six-handed duplicate matches. Reason: "better" needs a fixed opponent; delete it when a newer yardstick replaces it.
