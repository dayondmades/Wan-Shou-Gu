# Chapter 1: The Arrival (about 25 min, playable)
Player: the Shiba ronin. Setting: Spring Path, Bridge, Village edge. Enemies: Paper Hands. Rule: every scene must be playable or skippable, never a long talk.

## Tone and voices
- Elder Doge: calm, riddles, short lines, "much patience, very wisdom" jokes sparingly.
- Cheems (baker): nervous, rolls his Rs, loves bread ("bamburger").
- Pepe (herbalist): dry, tired, sarcastic, secretly brave.
- Paper Hands: whisper in panic ("sell... sell...").
- Rug Lord: slow, polite, scary calm. Never shouts.
- Ronin: few words, mostly choices.

## Flags (saved with progress)
mercy (spared the scout), truth (told villagers the secret), defiance (refused the Rug Lord), trust (0-10, villagers), ruthless (0-3)

## Beats
1. ARRIVAL (cinematic 20s, skippable): mist, gate, Ronin crosses the Spring Path. Title card. Objective: "Reach the spring".
2. THE ELDER (talk + tutorial): Elder Doge sits at the spring. Teaches move, jump, strike, dodge via 3 short drills. Gives the staff blessing (HP +). Line: "You came to find a valley. The valley has been waiting to find you."
3. THE RAID (combat 1): bell rings. 3 Paper Hands (2 Slashers, 1 Thrower) hit the bridge. Teaches telegraphs red/yellow/purple. Quest "Drive off the Paper Hands".
4. AFTERMATH: loot = a scrap of crimson carpet with a gold thread. Elder goes pale: "I know this weave."
5. VILLAGE: meet Cheems and Pepe. Side quests (optional, each +1 trust):
   - "Stolen Bread": 5 sacks hidden around the Spring Path (climb/ledge use).
   - "The Last Lantern": Pepe's lantern fell below the bridge. Use the ladder/climb. Reward: lantern lights the night path.
6. CHOICE 1 (the scout): a wounded Thrower is left alone, begging. Options:
   - SPARE: mercy=true. He gives the Rug Lord's route and a name: "Mr. Soggy". Cheems is angry (trust -1) but Soggy later helps in Ch2.
   - DEFEAT: ruthless+1, trust +1 now. Villagers cheer. The Rug Lord later knows the Ronin has no mercy.
7. CHOICE 2 (the secret): Elder admits the Rug Lord is "Rugo", his first student, once the valley's hero who lost everything to a bad trade and turned bitter. Elder asks the Ronin to keep it quiet. Options:
   - TELL VILLAGERS: truth=true. Fear rises but trust +2 (honesty). Elder is hurt, then proud.
   - KEEP SECRET: peace now. If discovered in Ch2, trust -3.
8. THE BRIDGE (cinematic + choice 3): night. Rug Lord stands on the bridge, carpet cloak moving by itself. No fight yet. He is polite. He offers the Ronin a place beside him: "The valley is a market. You are a coin. Choose who spends you."
   - REFUSE: defiance=true. He smiles, bows, leaves. Ch2 starts with the valley prepared.
   - PRETEND TO ACCEPT: he sees through it, "Clever. I like clever." Ch2 starts with the Ronin trailed by spies.
   - CHALLENGE NOW: short Focus-only duel (scripted, 20s, unwinnable). Ronin is pushed off the bridge, rescued by Soggy if mercy=true, else by Pepe. Ch2 starts with the Ronin hurt but the village braver.
9. END CARD: "Chapter 2 starts soon." Show the flags earned as three gold seals.

## Ch1 rewards
XP, a staff upgrade at the spring, a cosmetic scarf (green) for 8+ trust, a hidden silver scarf if truth AND mercy are both true.

## Dialogue sample (Beat 7, use as the style guide)
ELDER: "Rugo ran this valley's market when it was still a field. I taught him the staff. I did not teach him when to stop."
RONIN choices: [Tell the village.] [Keep it quiet.] [Why him?]
CHEEMS (if told): "He... was bamburger man's friend? Oh no. Oh no no no."

## Implementation brief for the agent (paste after the audio task)
Build a small quest and dialogue system, data-driven so I can write more chapters without code:
- `src/story/ch1.json`: nodes {id, speaker, text, choices[{text, setFlag, goto}], onEnter events}.
- `src/story/flags.ts` in Zustand, saved to localStorage.
- Dialogue UI: bottom box, name plate, typewriter text, tap to advance, choices as large buttons (mobile), skip button on cinematics.
- Quest tracker top-left with the current objective; quest_accept / quest_complete sounds already exist.
- Beats 1-9 as scripted triggers in the scene; reuse the Paper Hands encounter for beat 3; beat 8 camera and fade scripted.
- Side quest items: sack pickups and the lantern, using the climb system.
- Prototype Beats 1-5 first, then stop for my review. Keep missing assets from crashing the game.
