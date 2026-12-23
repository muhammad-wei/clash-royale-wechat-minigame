# Game Product SPEC — Three-Stage Delivery Plan

**Status:** Draft for implementation  
**Version:** 1.0  
**Target platform:** WeChat Mini-game, with a browser prototype for fast iteration  
**Implementation branch:** `feat/stage-1-playable-mvp`

## 1. Product intent

Build an original, mobile-first real-time lane strategy card battler. Players spend regenerating energy to deploy units and defensive structures, defend their own towers, and destroy the opponent's towers before time expires.

The game may be inspired by the broad genre conventions of real-time lane battlers, but must use its own name, fictional world, characters, illustrations, sound, text, UI identity, and balance. It must not use Supercell/Clash Royale assets, characters, logos, UI artwork, names, or other protected expressive material.

### Product principles

1. **Fun before monetization.** A complete, understandable match must be enjoyable without watching an ad or spending money.
2. **Small scope, high finish.** Ship one polished core loop before adding PvP, social systems, collections, or live operations.
3. **Mobile-first controls.** Card selection and deployment must be reliable with touch input on WeChat devices.
4. **Fair IAA.** Ads are optional or shown only at natural breaks; never interrupt live combat or determine match outcomes.
5. **Measure before scaling.** Validate retention and acquisition quality before investing in paid traffic.

## 2. Target player and core loop

**Target player:** Casual strategy players who enjoy short, readable, competitive matches and can learn the game in under two minutes.

**Core loop:**

1. Enter a match against an AI opponent.
2. Observe three battle lanes and the state of both sides' towers.
3. Select a card from a four-card hand.
4. Drag it to a valid deployment area and spend energy.
5. Units advance, engage enemies, and attack towers automatically.
6. Earn a win/loss result, then immediately replay or return to the menu.

**Match format (Stage 1 baseline):**
- One human player versus one rule-based AI.
- Three horizontal battle lanes (upper, middle, lower).
- Eight-card deck, four-card hand, cards cycle after deployment.
- Energy starts at 3, regenerates at 1 energy/second, and is capped at 10.
- Base match duration is 2:00. If crowns are tied, play up to 1:00 overtime.
- Destroying the King tower ends the match immediately. Otherwise, the side with more crowns at the end wins; equal crowns after overtime produce a draw.

The final rules and tuning may change after playtesting, but they must remain deterministic, documented, and covered by tests.

---

## 3. Stage 1 — Playable core and technical foundation

**Objective:** Turn the current prototype into a complete, stable, understandable game that can be tested with real WeChat Mini-game users.

### Included

- A branded menu with a clear start action and concise instructions.
- A complete single-player match against a rule-based AI.
- Three visually distinct horizontal lanes with correct touch-to-lane mapping.
- A battlefield with correctly positioned player and AI towers; no overlapping or mirrored placement errors.
- A working four-card hand and eight-card cycling deck.
- Energy costs, regeneration, maximum energy, and rejection of unaffordable plays.
- Correct deployment areas: player units/structures cannot be deployed in the opponent's half.
- Working unit movement, target selection, melee attacks, ranged projectiles, damage, death, tower damage, and crown scoring.
- Defensive structures remain stationary and attack valid enemies; they do not march as ordinary units.
- Projectile impact applies damage once, to the intended target only.
- AI deploys valid affordable cards and does not share or mutate the player's hand/deck state.
- Match timer, overtime, win/loss/draw resolution, replay, and clean match reset.
- Browser prototype and WeChat Mini-game runtime support.
- Deterministic headless tests for core battle rules and regression cases.

### Explicitly excluded

- Real-time PvP, matchmaking, player accounts, chat, guilds, leaderboards, and cloud saves.
- Card rarity progression, card upgrades, loot boxes, paid currency, or a collection economy.
- Advertising SDK integration, paid acquisition, and ad-based rewards.
- A large content campaign, elaborate narrative, or extensive cosmetics.
- Final production art/audio. Stage 1 may use original procedural placeholder art, but the interface must be legible and coherent.

### Stage 1 acceptance criteria

**Gameplay correctness**
- Both sides' towers render in distinct, correct positions and remain attached to the correct owner.
- A touch dropped in each of the three visible lane bands selects that lane; horizontal position does not accidentally change lane.
- A card dropped outside a valid player deployment area is returned to the hand and consumes no energy.
- An unaffordable card cannot be deployed and consumes no energy.
- A successfully deployed card consumes its cost exactly once and draws exactly one replacement card.
- Melee damage is applied once per attack interval.
- Ranged damage is applied once when the projectile reaches its original target; it is not also applied at launch and cannot hit an unrelated nearby target.
- Defensive structures do not move from their deployment position and can attack enemies in range.
- Destroyed towers award exactly one crown.
- King-tower destruction ends the match immediately.
- At 2:00, an unequal crown score resolves the match. A tie enters overtime.
- At 3:00, a still-tied match resolves as a draw; overtime cannot run forever.
- Replay resets timers, overtime, crowns, units, projectiles, energy, hands, and AI state.

**Runtime and input**
- No uncaught exceptions during a full match, a replay, or repeated card drag/drop.
- Input coordinates map correctly in the browser and WeChat simulator at supported portrait aspect ratios.
- The game loop uses a bounded fixed timestep and does not enter an unbounded catch-up loop after a background/resume pause.
- A developer can run the documented headless test command and receive a non-zero exit code on failure.

**Playtest gate**
- At least five external testers can start, understand, and finish a match without developer assistance.
- No known blocker prevents a complete match from being played on a WeChat simulator/device.
- The build is suitable for a small closed test; it is not yet considered ready for broad promotion.

### Stage 1 deliverables

- Working prototype and source code.
- Updated `SDD.md` describing the actual architecture and rules.
- Headless regression tests and documented run instructions.
- A short playtest checklist and a known-issues list.

---

## 4. Stage 2 — Retention, progression, and content quality

**Objective:** Give players a reason to return after the first match, without introducing systems that distract from the battle loop.

### Included

- A short interactive first-match tutorial that teaches energy, card deployment, lanes, and towers.
- A readable result summary with replay and return-to-menu actions.
- Lightweight progression based on play, such as player level or a small set of unlockable cards/arenas. Progression must not create an unfair pay-to-win advantage.
- A small set of daily/rotating objectives that encourage varied play rather than repetitive grinding.
- A modest content expansion: enough distinct units/cards and AI behaviors to create meaningful choices.
- Basic, privacy-conscious product analytics for funnel, match completion, retention, match duration, card usage, and stability. Events must not contain unnecessary personal data.
- Performance, accessibility, localization readiness, and visual/audio polish based on observed playtests.

### Explicitly excluded unless separately approved

- Real-time PvP and matchmaking infrastructure.
- User-generated content, chat, guilds, or social moderation systems.
- Complex gacha/loot-box economies or aggressive monetization.
- Large-scale paid acquisition.

### Stage 2 acceptance criteria

- First-time players can complete the tutorial and start a normal match without external instructions.
- Tutorial completion, match starts, match completions, replay actions, and crashes can be measured reliably.
- Core progression persists across ordinary app restarts using an appropriate WeChat-supported storage mechanism.
- A returning player has a clear next objective without being forced to watch an ad.
- The game retains a stable frame rate and input response on the agreed target-device range.
- No progression reward can silently corrupt the deck, match state, or card definitions.

### Stage 2 validation gate

Use a closed cohort and review retention and qualitative feedback before beginning broad acquisition. Initial working targets (not guarantees or platform requirements):
- D1 retention: at least 25%.
- D7 retention: at least 8%.
- At least 70% of started matches reach a valid result rather than ending due to an error or abandonment.
- Crash-free sessions: at least 99%.

Targets may be revised with cohort size and traffic source clearly recorded. Do not optimize for a metric by harming the actual play experience.

### Stage 2 deliverables

- Onboarding/tutorial.
- Lightweight progression and repeatable objectives.
- Additional balanced content.
- Analytics event dictionary and privacy notes.
- A playtest report summarizing cohort size, retention, completion, stability, and player feedback.

---

## 5. Stage 3 — First 1,000 users, distribution, and IAA

**Objective:** Reach the first 1,000 genuine users, learn which acquisition channels produce retained players, and introduce compliant in-app advertising only after the core experience is validated.

### Growth approach

Prioritize low-cost organic distribution first:
- WeChat group/community sharing with a clear invitation and a playable reason to share.
- Short gameplay clips and demonstrations on relevant Chinese social/video platforms.
- Creator/community playtests and feedback loops.
- Shareable match outcomes or challenges only when they provide real social value and respect platform rules.

Do not use fake users, incentivized traffic that violates platform rules, misleading claims, automated engagement, or spam invitations. Distinguish cumulative unique users from daily active users and installs where the platform reports different definitions.

### IAA scope

- Start with optional rewarded video for a clearly disclosed, non-essential benefit (for example, a cosmetic token or an extra daily challenge attempt).
- Consider an interstitial only at a natural break after a match or when returning to the menu, subject to WeChat policies and frequency controls.
- Never show an ad during a live match, during a card drag, immediately before a decisive combat action, or as a requirement to claim a basic match result.
- Provide an ad-free path through the core game loop.
- Handle unavailable ads, skipped ads, and failed callbacks without blocking gameplay or granting an unearned reward.
- Do not add banner ads over the battlefield.

All ad placements, eligibility rules, user disclosures, consent flows, and revenue settings must be checked against the current WeChat Mini-game console and applicable policies immediately before release. This SPEC does not hard-code a platform eligibility threshold.

### Stage 3 acceptance criteria

- Reach 1,000 genuine cumulative users as reported by the relevant platform analytics, with the measurement definition recorded.
- Attribute users to acquisition channels where permitted, and compare retention by source.
- IAA only becomes active after the game passes Stage 2 validation and the platform approves/enables the required monetization capability.
- Rewarded ad rewards are granted once, only after a successful completion callback, and are idempotent against duplicate callbacks.
- Ad failures never crash, soft-lock, or prevent a user from continuing the game.
- Interstitial frequency is capped and can be remotely disabled or quickly rolled back.
- Core retention and match completion do not materially degrade after IAA release.
- Revenue, impressions, opt-in rate, ad failures, retention, and match completion are reviewed together; revenue alone is not a success measure.

### Stage 3 validation gate

Treat 1,000 users as an acquisition milestone, not proof of product-market fit or a guaranteed IAA approval condition. Verify eligibility in the live WeChat console. Scale only those channels whose users show acceptable retention and match completion.

### Stage 3 deliverables

- Acquisition experiment log and channel report.
- IAA placement specification, frequency caps, callback handling, and rollback switch.
- Monetization and retention dashboard.
- Post-release report for the first 1,000 users.

---

## 6. Cross-stage quality requirements

### Security and platform compliance
- Use only the official WeChat Mini-game APIs and approved monetization interfaces.
- Keep app identifiers and environment-specific configuration accurate; do not commit secrets.
- Respect platform review, privacy, data collection, advertising, and sharing policies.
- Do not claim that an ad was watched or a reward was granted without the platform's successful completion signal.

### Maintainability
- Keep game rules in the simulation layer, separate from rendering and platform input.
- Keep platform-specific APIs behind the adapter.
- Keep card definitions data-driven.
- Add regression tests for every confirmed gameplay bug.
- Update this SPEC when scope or acceptance criteria change; update `SDD.md` when implementation architecture changes.

### Definition of done for a stage
A stage is complete only when all of its acceptance criteria are met, tests pass, the relevant documentation is updated, and no known critical blocker remains. A feature being coded is not the same as a stage being complete.

## 7. Delivery order

1. **Stage 1A — Correctness:** repair battlefield geometry, deployment input, combat resolution, AI state separation, and match end conditions.
2. **Stage 1B — Testability:** add deterministic tests, reset/replay coverage, runtime checks, and clear run instructions.
3. **Stage 1C — Playability:** polish feedback and UI, run device/simulator playtests, resolve blocking feedback.
4. **Stage 2 — Retention:** tutorial, lightweight progression, daily objectives, analytics, and quality improvements.
5. **Stage 3 — Growth and IAA:** reach 1,000 genuine users, validate channels, then introduce compliant and restrained advertising.

**Current implementation priority:** Stage 1A. No ad SDK or growth mechanics should be added before Stage 1 and Stage 2 gates are met.
