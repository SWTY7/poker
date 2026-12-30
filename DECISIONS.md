# Decisions

- TODO: confirm date. Client-side only, no backend, no LLM. Reason: static deploy on GitHub Pages (README).
- TODO: confirm date. GTO strategy is trained offline and shipped as static JSON. Reason: nothing may solve at runtime in the browser.
- 2026-09-25 One bot kind (PsychBot + solved strategy); simpler bots retired. Reason: `docs/combined-bot.md`.
- 2026-12-31 The interface is Quiet only, in light and dark; Classic and Realistic are removed (sunwoo). Reason: picked B out of six directions, `docs/picks/2026-12-30-new-design/`, rules in `design.md`.
- 2026-12-31 PROPOSED: the Quick Play / Career / Home Game switch is gone; Home lists World Tour, Quick Play, Cash game and Home game. The saved `poker.mode` is ignored. Reason: one screen less before a hand.
- 2026-12-31 PROPOSED: saved looks from the old themes are ignored, so everyone starts on the system's light or dark. Reason: the old save always held a mode, even when nobody had chosen one.
- 2026-12-31 PROPOSED: calling all-in needs a second press, raising all-in needs the slider at its far end. Reason: hard to do by accident.
- 2026-12-31 PROPOSED: a player who busts out of a tournament finishes in the place they went out in, even if they watch on. Reason: watching could move them up into the money.
- 2026-12-31 PROPOSED: the table shows plain chip counts; money screens show `$`.
- 2026-12-31 PROPOSED: the touch shortcuts (swipe up to fold, double-tap to check or call) are gone. Reason: the slider does both in one movement, and a stray swipe could fold.
- 2026-12-31 PROPOSED: blinds, tournament level, players left and everyone's position are in the table menu, not on the table. A rise in the blinds is said when it happens, and the end of a hand says who gets paid when one more player has to go out. Reason: Quiet shows one decision.
