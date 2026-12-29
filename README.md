# Crystal Crypt

A 2D top-down roguelite twin-stick shooter with an **endless descent**, a daily challenge and an
online leaderboard. Built with Phaser 3 + TypeScript (strict) + Vite + Vitest. All game data lives
in `src/data/*.json`.

Made by **JJ**.

> "Crystal Crypt" is a working title.

## How to play

- Descend into the dungeon level by level – the **depth** never ends. Every 5th level is a **boss**.
- Three biomes (Crystal Crypt → Overgrown Ruins → Blood Crypt) repeat in a loop. The deeper you go,
  the more health and damage enemies have, the more often they are elites, and from depth 4 they
  gain **affixes** (Shielded, Splitting, Teleporting, Burning).
- **After every boss** you pick 1 of 3 buffs: general ones plus buffs made for your hero.
- Floors have side rooms: chests, a shop, statues and **event rooms** – a blood altar, a cursed
  chest, a challenge stone or a secret room behind a cracked wall.
- Gems, materials, hero upgrades and achievements carry over between runs (the hideout: heroes,
  forge, stats, achievements).
- The main menu leaderboard shows who got the deepest – endless mode and today's **daily
  challenge** (same map and hero for everyone, no upgrades).

### Heroes

| Hero                  | Style                                                     | Skill (Space/RMB) | Skill (F)     |
| --------------------- | --------------------------------------------------------- | ----------------- | ------------- |
| Sister Maren          | battle nun with a holy hammer                             | Holy Shield       | Divine Smite  |
| Kael, Lord of Shadows | necromancer – raises fallen enemies as shadow soldiers    | Arise             | Release Souls |
| Mage                  | area damage – clears rooms, weaker against single targets | Storm             | Cultivation   |
| Ragnvald the Iron     | viking tank, gets stronger when wounded                   | War Cry           | Axe Throw     |
| Akio the Ronin        | fast samurai, sends bullets back                          | Whirlwind         | Lunge         |

### Weapons, items and elements

- **44 weapons**: guns, staffs, tomes (orbiting orbs, black holes), wands, daggers, greatswords
  (shockwaves), blunt weapons (ground slams), chakram, flamethrower and more.
- **Rarities**: common → uncommon → rare → epic → legendary → **mythic** (mythic items drop only
  from bosses from depth 10, some are unlocked by achievements).
- **Trinkets**: 1 amulet + 2 rings with stats or effects (Thorns, Phoenix, Bloodstone…).
- **Elements**: fire (burn), poison (stacks), frost (slow → freeze), shock (sparks). Combos:
  fire + poison = Toxic Blast, shock + frozen = Shatter, fire + frost = Steam. Two items of the
  same element activate a **synergy**.

### Controls (PC)

WASD/arrows move · mouse aims · LMB attack · Space/RMB skill · F second skill · Shift dodge roll ·
Q swap weapon · E interact · T auto-aim / mouse · Esc pause (continue, settings, quit to menu) ·
N settings · F1 debug panel · F2 stress test (dev only)

## Art and music

The pixel art is original and drawn in code (`src/art/`, `src/ui/PlaceholderTextures.ts`);
sound effects are synthesized with WebAudio. Music is CC0 from OpenGameArt (files in `public/music`,
track list and authors in `src/data/music.json` and [CREDITS.md](CREDITS.md)). Music volume can be
changed in Settings.

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest
npm run lint     # ESLint
npm run build    # type check + production build into dist/
```

Code comments are in Czech; the game itself is English only.

## Online leaderboard (Supabase)

Without any setup the game uses a **local** leaderboard (this browser only). For a leaderboard of
all players:

1. Create an account and a project at <https://supabase.com> (the free plan is enough).
2. In the project open **SQL Editor → New query**, paste the contents of `supabase/schema.sql` and
   **Run** it. It creates the `scores` table with rules: anyone can read and add scores, nobody can
   change or delete them. It is safe to run again on an existing table (e.g. after an update that
   added the daily challenge).
3. In **Project Settings → API** copy the _Project URL_ and the _anon public_ key.
4. Create `.env.local` in the project root (see `.env.example`):

   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   ```

5. Run `npm run dev` or `npm run build` – the menu will show "Online leaderboard of all players".

The anon key is public (it ends up in the game build); that is fine for Supabase – writes are
guarded by RLS rules and table checks. It cannot prevent cheating (fake scores sent through the
API), though; a truly fair leaderboard would need server-side run validation.

## Deploying as a web game

`npm run build` creates a static site in `dist/` (relative paths, works from a subfolder too).

- **itch.io:** zip the contents of `dist/` → _Upload new project_ → _Kind: HTML_ → upload the ZIP →
  tick "This file will be played in the browser".
- **Netlify:** drag the `dist/` folder onto <https://app.netlify.com/drop>.
- **GitHub Pages:** push the contents of `dist/` to a `gh-pages` branch (or use a GitHub Action for
  Vite).

The `VITE_SUPABASE_*` variables are baked into the build – set them before `npm run build` (locally
in `.env.local`, on Netlify/GitHub in the build settings).

## Status

- [x] Core: combat, level generator, loot, enemy AI, heroes, buffs, bosses, meta progression, polish
- [x] Endless descent with scaling, buffs after every boss, 7 bosses
- [x] 5 heroes with two skills each, dodge roll
- [x] 44 weapons, 6 rarities, trinkets, elements with combos and synergies
- [x] Enemy affixes, event rooms, achievements with unlocks
- [x] Leaderboard (Supabase + local fallback), daily challenge, English UI
- [ ] Co-op – postponed
