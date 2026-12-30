# One bot: instinct, anchored to the solve

*Design and measurement record for how PsychBot and the CFR blueprint were combined (2026-09-25). Read this
before changing `psych-bot.ts`'s `anchoredChoice`, a profile's `discipline`, or anything that feeds either.*

## What changed

Tables used to seat four separate kinds of bot, drawn at random per seat: a pot-odds calculator
(`HeuristicBot`), the same calculator with personality dials (`PersonalityBot`), the psychological model
(`PsychBot`), and a "solved" seat that played the pure blueprint heads-up and PsychBot otherwise. Nothing
blended. A seat was one of them, and the solved seat *switched* between two strategies per decision.

Now every seat is a `PsychBot`. Once the blueprint downloads, each bot gets it (`useFundamentals`). Where the
blueprint has an answer (heads-up, a trained depth), the bot *blends* it with its own valuation. What makes a
table varied is the character each seat draws (`profile.ts`'s `CAST`), which now includes how much that
character has studied: `discipline`. `PersonalityBot` was deleted. `HeuristicBot` stays only as the engine
tests' cheap driver and the benchmarks' floor.

## The mechanism

A professional has a studied default and moves off it when their own read of the spot says moving pays.
The published form of exactly that is KL-regularized play ("piKL", Jacob et al. 2022). It was built to
model players who are strong *and* recognisably human:

    pi(a)  ∝  anchor(a) · exp( q(a) / temperature )

    anchor(a)    = discipline · solve(a)  +  (1 − discipline) · [a is instinct's favourite]
    q(a)         = PsychBot's own subjective value of a, in pots, relative to its best action
    temperature  = 0.25 · discipline / (1 − discipline)
    discipline   = profile.discipline · (1 − 0.8 · tiltIntensity)

- Discipline 0 is exactly the old PsychBot: argmax of its own valuation. `RATIONAL` stays at 0, so every
  bias test still compares against the unmodified model.
- Discipline 1 is exactly the solve.
- Tilt wears discipline down. The studied default is the first thing that goes when a player steams.
- Where the solve has no answer, nothing changes: pure instinct. Since 2026-12-30 that is rare: the table
  blueprint (last section) answers every spot with three or more dealt in.

`BlueprintBot.strategyFor` / `BlueprintSetBot.strategyFor` expose the solve's whole mixed strategy as legal
table actions, instead of one sampled action, which is what the blend needs.

## What was measured, and what it changed

`npm run benchmark:pro -- [pairs] [discipline] [dealSet]`: heads-up at 20bb, duplicate-scored (every deal
played both ways). Three matchups: pure solve vs a recreational bot (`AVERAGE_HUMAN`, which also gets the
solve, at its own discipline of 0.15); the pro vs that same recreational bot; the pro vs the pure solve.
Error bars are one standard error.

### Round 1: reads also loosened discipline — rejected

The first version also divided discipline by `1 + 4 · |aggression read|`, meaning "a pro deviates when they
have a read". Deal set 0, 4,000 pairs:

| pro discipline | pro vs rec | pure solve vs rec | gain from blending | pro vs pure solve |
|---|---|---|---|---|
| 0.85 | +21.2 ± 9.6 | +38.7 ± 9.4 | −17.5 | −9.6 ± 8.4 |
| 0.95 | +22.6 ± 10.7 | +38.7 ± 9.4 | −16.1 | −14.6 ± 8.4 |
| 0.99 | +50.5 ± 10.8 | +38.7 ± 9.4 | +11.8 | −0.6 ± 8.4 |
| 0.85, read term removed | +42.9 ± 10.2 | +26.5 ± 9.5 | +16.4 | −1.5 ± 8.4 |

**What I concluded at the time, and why it was wrong.** I attributed these losses to the read term. My
explanation: the 35% baseline is a full-table number, heads-up everyone bets more, so the "read" fired
against everyone. **Measured afterwards, that's false.** Heads-up, the solve playing itself bets or raises
33% of the time, and the recreational and pro bots about 35%, so the read was ≈ 0 (|bias| ≤ 0.03) and
the term barely changed discipline. The differences between these rows are **run-to-run noise**. A tiny
change in one probability sends a whole simulated session down different decisions, so even
shared-seed comparisons at 4,000 pairs swing by roughly ±10 bb/100. Removing the term was harmless,
since it did nearly nothing, but not for the reason given. Round 3's larger sample is the one to trust.

**Where the baseline really was wrong** (found while calibrating it properly): *multiway*. At a full table
players bet or raise only about 12% of the time, so the old 35% baseline read nearly everyone as
**passive**, which lowered every bot's belief that a bet was a bluff by up to 0.21. Measured at a 6-player
table with the old model after 120 hands: reads from −0.10 to −0.35 for five of six players. Fixed by
per-setting baselines, measured rather than chosen; see "Calibrated reads" below.

### Round 2: fresh deals, read term removed

Deal set 1, 4,000 pairs:

| pro discipline | pro vs rec | pure solve vs rec | gain from blending | pro vs pure solve |
|---|---|---|---|---|
| 0.70 | +36.0 ± 10.3 | +43.6 ± 9.4 | −7.6 | −23.8 ± 8.7 |
| 0.85 | +50.8 ± 10.3 | +43.6 ± 9.4 | +7.2 | −22.1 ± 8.4 |
| 0.95 | +30.0 ± 9.8 | +43.6 ± 9.4 | −13.6 | +16.7 ± 8.0 |

These don't agree with round 1. d = 0.85 against the solve went from −1.5 to −22.1. At 4,000 pairs the error
bars are as large as the effects. There is also a structural reason to expect the blend to leak (below).

### Round 3: 12,000 pairs, shared fresh deals

Deal set 2, 12,000 pairs, both disciplines on the same deals, so their difference is less noisy than either
number alone:

| pro discipline | pro vs rec | pure solve vs rec | gain from blending | pro vs pure solve |
|---|---|---|---|---|
| 0.85 | +47.9 ± 5.9 | +39.0 ± 5.4 | **+8.9** | −2.9 ± 4.9 |
| 0.95 | +50.1 ± 5.6 | +39.0 ± 5.4 | **+11.1** | −4.2 ± 4.8 |

**Reading it:** this is the shape piKL is supposed to produce. Against a recreational player the pro wins
more than pure GTO does, and against GTO itself it's a statistical draw. At d = 0.85 the gain over pure GTO
came out positive on every deal set tried (+16.4, +7.2, +8.9). The one alarming number, −22.1 against the
solve in round 2, didn't reproduce at three times the sample, so it reads as the tail of a noisy 4,000-pair
run. It's still honest to call the gain *suggestive* (about 1.5–2 standard errors per run), not proven. 0.85
and 0.95 can't be told apart at this precision. `PRO` stays at 0.85, which leaves more room for its human
side (tilt, instinct) to show.

**What this doesn't claim:** that the blend beats GTO. It doesn't, measurably, and it isn't designed to. A
balanced opponent can't be exploited, only matched. The claim is narrower: leaning on the solve while still
listening to instinct costs nothing measurable against a strong player and earns more against a weak one.

## Why the blend can cost EV, and what would fix it

The exp term doesn't only act on the instinct share. It re-weights *every* frequency in the solve's mix
toward PsychBot's valuation. piKL assumes that valuation is a good estimate of value (in the original work
it comes from search). PsychBot's is deliberately a *human* one: prospect-theory distorted, one street
deep, "flatters aggression" by its own header. So even without a read, a moderately disciplined bot gets
nudged off balance in every spot, and a balanced opponent (the solve) can punish that.

That's fine, and intended, for recreational characters: their instinct is supposed to be flawed. For a
professional, deviations should come from information that's actually reliable. That points at the gaps doc
rather than more tuning here: calibrated reads and exploits applied directly to the solved mix (item 5),
and a valuation that stops flattering aggression (items 1–2).

## Calibrated reads, range reading, blockers (2026-09-25)

Built on top of the blend (details in `human-strategy-gaps.md` items 3–5):

- **Calibrated reads** (`opponent-model.ts`): each action is recorded with its setting (heads-up or multiway,
  facing a bet or not, preflop or postflop). Reads are measured against a *measured* normal for that
  setting (`npm run calibrate:reads`). Confidence grows with evidence. The model also tracks postflop bet,
  fold, call and raise rates per player.
- **Range reading** (`range-reading.ts`): Bayes over all 1,326 combos, action by action, on the board as
  it was. Each postflop action is cut relative to what the player can still hold, at the rate *that
  player* takes it.
- **Blockers** (`splitAgainstBet`): an opponent continues with strong hands plus the top `defence` share of
  their own range, chosen without seeing the hero's cards. Then the hero's cards are removed.
- **Targeted exploits** (`exploits.ts`): heads-up, a read adjusts the solve's mix directly before the blend.

### How it was measured

The new bot was A/B-tested against an exact copy of the previous one: duplicate-scored heads-up, and a
six-handed duplicate where every deal is played twice with new and old bots swapping seats. It was also
tested against the pure solve, the one opponent that can't be exploited, so "beats the old bot" can't
just mean "exploits the old bot's quirks".

### The first version was worse, and switching pieces off isolated why

With everything on, the recreational bot **lost 64 bb/100** heads-up to its previous self. Ablations
(recreational, heads-up 20bb, vs previous bot, 1,500 pairs):

| variant | bb/100 |
|---|---|
| everything new switched off (control) | +0.0 ± 0.3 |
| range reading off | +193.8 ± 12.1 |
| range reading only for opponents who checked or called | +195.2 ± 12.3 |
| range reading only for fold equity | +191.8 ± 13.0 |
| range reading only for opponents who **bet** | **−83.2 ± 16.0** |

So the harm is specifically in reading a *bettor's* range to decide whether to call. That needs a bluff
share, and from actions alone the only estimate is the level-k belief (about 12% for a typical level-1
player). The previous bot bets 63% of the time when checked to, heavily polarized, so its real bluff share
is far higher. Reading its bets as mostly value made the new bot fold its way to a loss. Calibrating
widths from observed rates (the second design) didn't fix it, because the width was never the issue; the
bluff share is. **Shipped:** tracked ranges everywhere except a bettor's range for the call decision, which
keeps the old value-plus-air mixture. What would fix it properly is showdown information: seeing what
bettors actually held.

### Final numbers

Head-to-head against the previous bot:

| matchup | bb/100 |
|---|---|
| heads-up 20bb, recreational (3,000 pairs) | +174.8 ± 9.3 |
| heads-up 20bb, pro | −1.5 ± 9.9 |
| heads-up 100bb, recreational | +716 ± 31 |
| heads-up 100bb, pro | +5.0 ± 37.6 |
| six-handed 40bb, whole cast (1,200 deals) | +163.7 ± 27.5 |

Against the pure solve (4,000 pairs, same deals):

| character | new | previous |
|---|---|---|
| recreational | −30.3 ± 9.3 | −26.1 ± 9.4 |
| pro | −7.3 ± 8.3 | +8.7 ± 8.4 |

**Reading it:** the new bots beat the previous ones heavily, heads-up and six-handed, and it's the
instinct-driven characters that gain; the pro mostly follows the solve either way. Against the pure solve
there's no measurable difference, which is what reads and exploits should do: they earn from flawed
opponents, and an unexploitable one offers nothing. **Retraction:** an intermediate run showed the
recreational bot losing less to GTO (−30 vs −43). That didn't reproduce; the previous bot measured −26
here. It was noise.

`npm run benchmark:pro -- 4000 0.85 2` on the final version, against round 3's numbers on the same deal set:

| matchup | now | round 3 |
|---|---|---|
| pure solve vs recreational | +23.0 ± 9.1 | +39.0 ± 5.4 |
| pro vs recreational | +14.5 ± 9.2 | +47.9 ± 5.9 |
| pro vs pure solve | +1.0 ± 8.4 | −2.9 ± 4.9 |

The recreational bot is harder to beat now, even for pure GTO. The pro still plays the solve to a draw. The
round-3 gain of the pro over pure GTO against recreational players is no longer visible (+14.5 vs +23.0,
within noise): a tougher opponent leaves less to exploit.

## Bet sizes, implied odds, showdown memory, and the multiway preflop book (2026-09-27)

Four additions (details in `human-strategy-gaps.md` items 1, 2, 4, 6 and 9, and `multiway-preflop.md`):

- **Implied odds** (`math/equity.ts`'s `multiwayShowdown`): a showdown is valued with the money later
  streets add when both hands turn out good. This replaced the old "shrink equity toward a coin flip"
  discount.
- **Five bet sizes, and size-aware reading** (`sizing.ts`): each size priced for what folds to it and what
  calls it. Opponents' bets are read by size, and how often each player bets big is learned.
- **Showdown memory** (`OpponentModel.observeShowdown`): river bets seen at showdown, scored value or bluff
  by size, move the belief about that player's bluffs.
- **The multiway preflop book**, asked before the heads-up blueprints (`firstAnswer`).

Measured the same way as before: A/B against an exact copy of the previous bot, duplicate-scored, and
against the pure solve.

### Ablations, six-handed at 100bb (new vs previous, 1,200 deals unless noted)

| variant | bb/100 |
|---|---|
| everything on (600 deals) | +156 ± 55 |
| everything on, deal set A | +210 ± 41 |
| everything on, deal set B | +197 ± 45 |
| without the preflop book | +242 ± 45 |
| without implied odds | +116 ± 69 |
| without the new sizes and size reading | +142 ± 34 |
| without showdown memory | +303 ± 52 |
| showdown memory, but never reading a bettor's range from it, set A | +215 ± 47 |
| the same, set B | +296 ± 51 |

**What it changed.** The first design also let showdown memory switch a bettor's range to the full read
range once six of their river bets had been seen ("now the bluff share is *known*"). That's the switch that
cost 83 bb/100 last round when the bluff share was guessed, and it didn't pay here either. With it off,
the two deal sets measured +215 and +296, against +210 and +197 with it on. That's not significant on its
own, but it leans the same way as the "no showdown memory at all" run. **Dropped.** Showdown memory now
feeds only the air share of the value-plus-air mixture used for bettors.

Everything else stays. None of the other removals measured better than the full bot beyond noise. The
book is also not *for* beating this particular opponent: it's the solve, and its job is to be hard to
exploit.

**One caution on reading these.** Every run is chaotic: the same deals diverge once any decision differs,
so shared seeds don't cancel the variance between two variants. A difference between two rows needs about
twice the error bar of one row to mean anything.

### Final numbers (trust switch dropped, baselines re-measured)

Head-to-head against the previous bot (2,000 heads-up pairs; 1,200 six-handed deals):

| matchup | bb/100 |
|---|---|
| heads-up 20bb, recreational | +34.0 ± 8.9 |
| heads-up 20bb, pro | +9.4 ± 11.8 |
| heads-up 100bb, recreational | +94.0 ± 27.1 |
| heads-up 100bb, pro | +120.4 ± 44.2 |
| six-handed 100bb, whole cast | +236.3 ± 44.9 |

Against the pure solve, heads-up 20bb (same deals for new and previous):

| character | new | previous |
|---|---|---|
| recreational | +8.4 ± 11.1 | −40.4 ± 13.0 |
| pro | +2.8 ± 11.7 | −1.6 ± 11.9 |

Separately, the pure 20bb blueprint against the recreational bot with no book at all measured +1.8 ± 5.8 and
+9.3 ± 6.0 on two deal sets (4,000 pairs each). It used to be +31.4.

**Reading it:** the gain is now everywhere, not just six-handed. The biggest change is the recreational
bot against GTO: from losing 40 bb/100 to no measurable loss. Its biases are all still there (tilt, loss
aversion, the reference point). What changed is that its valuation stopped being one street deep and
single-sized, and those were the flaws a balanced opponent was punishing. The pro still plays the solve to
a draw, which is what it should do. Nothing beats a balanced opponent measurably, and the gains show
against the previous, more exploitable bots.

The first heads-up run of this round, *with* the trust switch and the old baselines, measured −4.0 ± 9.3
(recreational, 20bb). The final version measured +34.0 ± 8.9 on the same deals. Most of that difference
is the two changes above. Some of it is run-to-run chaos, and it shouldn't all be credited to them.

## A full table (2026-12-30)

`npm run benchmark:table` plays six-handed with 100 big blinds, seats rotated so that every player holds every
seat's cards, and reports bb/100 with one standard error over whole sessions. The scripted opponents are in
`scripts/table-bots.ts`: *ABC* plays only good starting hands, bets good made hands and folds the rest; *TAG* is
tighter by position and more aggressive. `scripts/baseline-bot/` is a frozen copy of the bots as they were
before this section. Tuning and final deals never overlap, and nothing was tuned on the final ones.

### Why the bots played badly there

- **After the flop nothing was solved.** In any hand that began with three or more players the heads-up
  blueprints answered 0 of 2,120 two-player decisions after the flop: they only recognise hands that began
  heads-up. So every flop, turn and river at a full table was instinct, not only the crowded ones.
- **Before the flop the book ran out.** It had no answer for 322 of 1,056 decisions (a limp, or a raise it did
  not list). On those, instinct played 60-68% of hands for the PRO character and 55-59% for the cast.

### What was tried

- **The table blueprint** (`src/gto/holdem/table-*.ts`): the whole hand for three to six players, solved
  offline by external-sampling MCCFR, the method behind Pluribus, over a coarse summary of the situation:
  hand strength and draw on this board, price, pot, depth, position, how many opponents are left and who has
  been betting. Kept.
- **Which solve goes first.** The older preflop trees estimate what a called pot is worth; the table solves the
  play after the flop too. Three seats each, tuning deals, table first against trees first: +2.0 ± 1.4 at
  100bb, +1.6 ± 1.3 at 40bb, −0.4 ± 0.8 at 15bb. Table first plays 23% of hands and trees first 29%. Kept: table first.
- **Habits** (`psychology/habits.ts`). The first version paid only calls a bonus and dreaded raising so much
  that Lisbon hardly ever raised (2% of hands). Curiosity now covers every way of staying in, and the dread is
  scaled by the character's loss aversion.
- **The climb.** With habits fading as fast as discipline grew, *ABC* already lost in Macau and lost most in
  Monte Carlo (−19 ± 6 on tuning deals). Habits now fade later, and the extra level of reasoning starts in
  Singapore, not Macau: tuning gave +17 ± 9 in Macau and −4 ± 7 in Monte Carlo.

### First final measurement, and what it led to

Planned beforehand on the final deals and stopped part way, because it showed a miss. Kept here because it
counts: *ABC* against the new bots made −4.1 ± 2.7 in Sydney, −8.2 ± 3.4 in Las Vegas and −5.7 ± 3.3 in
Singapore (400 sessions each), and three new Sydney bots beat three old ones by only +7.1 ± 4.8 (300 sessions).

Looking for the reason on tuning deals: the solved table played on its own beat the old Sydney bots by
+31.1 ± 4.8, but the characters following it to the letter made −3.4 ± 5.7. The table had **no answer to a bet
over the pot after the flop** with deep stacks, because training never made one. There the characters fell back
on instinct, which called 54% and raised 12% of the time. The old bots bet one and a half pots often, and a
person can too. Training now allows such a bet in 30% of hands (77M hands, same file size), and a huge raise it
never saw is read as the same raise with less behind. In ordinary play the new table is level with the previous
one (+0.0 ± 1.7). New Sydney against old Sydney went from −3 to +23.4 ± 6.5, still on tuning deals.

### Second final measurement, fixed before it was run

A third set of deals (`--deals=final2`), never used before, bots frozen. One session is 72 hands.

- *ABC* against the new bots: 600 sessions in Sydney and in Las Vegas, 300 in Singapore, 150 in each other city.
  "Late cities" means these last three; the target is judged on all of their sessions together, and each city
  is reported too. 100 sessions against the plain cast and 100 against PRO.
- Three new against three old bots, duplicate: Sydney 300 sessions, cast 100, PRO 100.
- The tight-aggressive, always-call and always-raise scripts against new and old cast, PRO and Sydney: 40 each.
- *ABC* against the old bots in every city, cast and PRO: 100 each.

### Second final measurement: results

Everything planned was run and nothing was retuned afterwards. bb/100, ± one standard error.

| *ABC* script in | against the old bots | against the new bots | new bots play (VPIP / PFR) |
|---|---|---|---|
| Lisbon | +10.8 ± 6.2 | +19.4 ± 7.7 | 41% / 7% |
| Prague | +32.8 ± 7.0 | +57.0 ± 9.1 | 40% / 6% |
| Cape Town | +20.1 ± 8.8 | +39.5 ± 11.4 | 45% / 9% |
| Buenos Aires | +27.8 ± 9.2 | +38.8 ± 8.5 | 40% / 10% |
| Macau | +31.9 ± 11.3 | +8.3 ± 6.4 | 33% / 11% |
| Monte Carlo | +36.5 ± 9.9 | +0.4 ± 4.9 | 29% / 13% |
| Singapore | +36.7 ± 10.1 | −13.5 ± 3.6 | 28% / 15% |
| Las Vegas | +23.3 ± 9.3 | −4.3 ± 2.7 | 26% / 16% |
| Sydney | +40.7 ± 9.6 | −6.0 ± 2.4 | 25% / 16% |
| **the last three together** | **+33.6 ± 5.6** | **−6.8 ± 1.6** | |
| plain cast | +37.7 ± 9.6 | +9.3 ± 8.1 | 30% / 13% |
| PRO | +32.1 ± 10.0 | −15.5 ± 5.7 | 28% / 15% |

| new against old, three seats each | bb/100 |
|---|---|
| Sydney | +24.1 ± 3.6 |
| PRO | +17.9 ± 7.5 |
| cast | +12.1 ± 5.5 |

| script | old cast | new cast | old PRO | new PRO | old Sydney | new Sydney |
|---|---|---|---|---|---|---|
| tight-aggressive | +29 ± 19 | +18 ± 16 | +61 ± 23 | −2 ± 10 | +86 ± 19 | −6 ± 12 |
| always call | −890 ± 82 | −641 ± 71 | −1826 ± 114 | −835 ± 82 | −1845 ± 106 | −579 ± 64 |
| always raise | −1257 ± 119 | −998 ± 142 | −2032 ± 130 | −629 ± 120 | −1737 ± 127 | −337 ± 106 |

What it says, and what it doesn't:

- The late cities beat a careful player, and the new bots beat the old ones clearly.
- **The climb is not strictly steady.** *ABC* wins less in Lisbon than in Prague (on tuning deals the two were
  close: +68 ± 12 and +78 ± 13), and the last three cities can't be told apart. Las Vegas alone is 1.6 standard
  errors below zero, not two.
- **The new bots punish wild play less.** Someone who calls or raises every hand still loses very fast, but the
  old PRO and Sydney bots took two to five times as much. The solve doesn't chase such players, and reads of an
  opponent adjust it only heads-up.
- A decision took 9 ms on average with the benchmark running on every core. 79 of 1.7 million were over
  150 ms, the slowest 0.49 s; the old bots did the same (slowest 0.53 s).
- *ABC* is a script. How hard the cities feel to a person is not measured.

### Lisbon softened, and an easy table (2026-12-31)

*ABC* earns from loose players who pay it off and little from careful ones, and Lisbon seats three careful rivals
where Prague seats two. More `habits` alone made the room fold more. What worked was curiosity: in Lisbon, 75%
of the price of a look before the flop and 60% after it doesn't feel like spending (usually 40% and 25%).
About 20 settings were tried on tuning deals, then the bots were frozen and measured on a fourth set of deals
(`--deals=final3`). bb/100 for *ABC*, ± one standard error; differences are paired on the same deals.

| table | sessions | *ABC* | bots play (VPIP / PFR) |
|---|---|---|---|
| Lisbon before | 400 | +38.4 ± 4.8 | 42% / 7% |
| Lisbon now | 400 | +114.6 ± 7.5 | 59% / 3% |
| Prague | 400 | +53.8 ± 5.6 | 40% / 7% |
| cast, hard | 300 | +7.6 ± 4.7 | 30% / 13% |
| cast, easy | 300 | +113.0 ± 10.4 | 58% / 5% |

Lisbon minus Prague went from −15.4 ± 5.7 to +60.8 ± 7.7. Easy minus hard is +105.4 ± 9.9.

In the hands read, Lisbon limps, checks a lot and calls out of curiosity. The odd call looks too loose: in 1,728
printed hands there were 24 calls of 40 big blinds or more on the river with a weak hand (15 before, 5 in Prague).
