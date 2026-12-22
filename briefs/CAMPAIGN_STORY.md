# The Valley Campaign: story bible (mission-driven Battle Royale, never-ending)
Tone: dark mature wuxia + meme-economy satire. Funny names, deadly serious stakes. Every mission = a story beat AND a twist. Missions are data (src/campaign/*.json), chapters keep being added.

## The world secret (drives everything)
The Rug Lord (Rugo) did not just rob the valley. He is buying it. Every mission he "pulls the rug" on a zone: stalls it, drains it, hires the zone's strongest fighters. The Valley's old spirit, THE LEDGER, a buried jade tablet at the High Pass that records every promise ever made in the valley, is the only thing that can undo his contracts. Whoever holds the Ledger rewrites debts. That's the prize of the whole campaign.

## Cast
- PLAYER: a nameless Wanderer (picks any unlocked fighter). Branded on the wrist with a red "SOLD" mark: Rugo already bought your contract. You are fighting to buy yourself back. (Gives every mission personal stakes.)
- ELDER DOGE: teacher of Rugo. Cryptic. Hiding that he signed the first contract.
- RUGO, THE RUG LORD: polite, never shouts, always offers a deal. Believes he is saving the valley from chaos.
- SOGGY (Mr. Soggy): defeated scout turned double agent. Comic relief with a spine. Sells info to both sides.
- LADY MINT: Rugo's golden-masked enforcer, ex-student, the Wanderer's mirror. Duels with a coin-edged fan.
- THE AUDITOR: faceless inspector who appears mid-mission, freezes the match, "reviews" your kills. Unkillable until Ch3. Terrifying.
- BONK, PENGU, POPCAT, PEPE: each owns a past with Rugo and a personal mission arc (below).

## Enemy factions (each changes how you fight)
1. PAPER HANDS: cowards, flee at 30% HP, swarm in 5s. Tutorial mob.
2. JADE WOLF CLAN (Ch1-2): pack hunters, flank, howl to summon, weak to cover fights.
3. IRON MONKS OF THE LONG BEAN (Ch2): armoured, parry-only heavies, purple unblockables, slow.
4. NIGHT CRANES (Ch2-3): stealth assassins, appear in mist and shadow, strike from rooftops.
5. THE ESCROW GUARD (Ch3): gold-sealed knights that cannot be hurt until you break the seal pillars.
6. HOLLOW HOLDERS: broken villagers who lost everything; you must restrain, not kill. Emotional enemy.

## CHAPTER 1: "SOLD" (Village, Spring, Bamboo Grove)
M1 THE BRAND (Village, tutorial, 5 min). You wake with the SOLD mark as Paper Hands raid at dawn. Learn move, strike, dodge by saving Cheems's bakery from a burning rug. Twist: the raiders were told your name before you arrived.
M2 BAD DEBT (Spring). Collect 5 "IOU stones" hidden around the spring from a trembling debt collector. Each stone is a villager's secret. Choice: return them (trust) or sell them to Soggy (gold). Ends with Soggy's first betrayal.
M3 THE QUIET GROVE (Bamboo, stealth-or-fight). Reach Pepe's shrine before the Night Cranes. Mist hides you; fighting loudly wakes the whole grove. Pepe confesses he left Rugo's inner circle. Reward: Pengu unlocks (his cousin was held by Rugo).
M4 CHAPTER BOSS: LADY MINT, "The Coin Dance". Duel on a flooded bridge of floating coins. Phase 2: she offers to buy you out mid-fight. Accept = fight ends early, bad ending flag. Refuse = full boss.
Twist end: Mint's mask cracks. She wears the same SOLD mark.

## CHAPTER 2: "THE RUG PULLS" (Waterfall, Mill, Bridge)
M5 THE FLOODGATE (Waterfall). Rugo shuts the dam to starve the mill. Race up the waterfall climbing, fight Jade Wolves on moving platforms, open 3 gates in time.
M6 THE LAST BATCH (Mill). Defend the mill until dawn in waves; the Iron Monks arrive at wave 5 and refuse to leave. Optional: spare a monk, he later returns the favour.
M7 DOUBLE AGENT (Bridge, no-kill mission). Escort Soggy across the bridge while hiding from the Auditor. Every kill adds to a "hunger meter" that spawns more guards. Soggy sells you out at the end... or doesn't (choice earlier decides).
M8 CHAPTER BOSS: THE IRON ABBOT, parry-only duel, purple windows only. Defeat unlocks Popcat's story and the first Hollow Holder cutscene.
Twist: Elder Doge's name is on the first contract.

## CHAPTER 3: "THE LEDGER" (High Pass, whole valley)
M9 THE LONG CLIMB (High Pass). The whole valley is the arena: shrinking zone is Rugo's debt collecting. Climb through storm and snow, Auditor chases you.
M10 CHAPTER BOSS: RUGO, three phases. 1: duel with a rug cloak that flies. 2: the arena becomes a marketplace of your own past kills (illusion). 3: he offers the Ledger for your freedom. Final choice: BURN the Ledger (everyone's debts vanish, valley free but spirit dies), RULE it (you become the new Rug Lord), or GIVE IT BACK to the valley (hard, longest ending).
Epilogue seeds: Mint wants revenge, the Auditor is "a customer of someone bigger". Chapter 4 begins: the valley is not the only market.

## Mission structure rules (apply to every mission)
- A mission = intro (10s cutscene or comic panel), 1 objective type, 1 twist mid-mission, 1 choice (optional), outro line.
- Objective types: Last Standing, Defend, Escort, Collect, Stealth, Timed Climb, Boss Duel, No-Kill, Hunt. Never repeat the same type twice in a row.
- Every mission has bonus goals (no damage, under 5 min, spare X). 3 stars each.
- Missions share the real BR map zones; only the zone circle, enemies and objectives change.
- Choices set flags (mercy, trust, greed, honor). Flags change enemies, dialogue and which ending is available.

## Never-ending growth
- Each new chapter = new zone variant + enemy faction + boss + one world twist. Ch4 seed: THE EXCHANGE (a floating city).
- Daily Contract (random mission remix) and Weekly Bounty (boss rematch with a modifier) fill the gaps.
- After Ch3, "Debt Mode": procedurally mixed missions with rising difficulty.

## Rewards
Fighter unlocks (Pengu M3, Popcat M8, Bonk after Ch1 boss if mercy), scarves/seals, weapon skins named after IOUs, titles like "Debt Free" and "Rug Burner".

## Agent implementation (Chapter 1 only first)
1. Mission data schema: id, zone, objectiveType, enemies[], twist event, choices[], rewards, stars.
2. Mission select map screen (valley map, locked chapters in fog).
3. Mission HUD: objective, bonus goals, star tracker.
4. Build M1 to M4 with the Paper Hands, Night Cranes and Lady Mint. Use existing enemy AI for Paper Hands; Night Cranes = stealth variant; Lady Mint = boss state machine with phase 2 buy-out choice.
5. Stop for review after M2.
