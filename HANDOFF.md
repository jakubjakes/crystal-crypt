# Předání projektu – stav k 22. 12. 2026

Hra **Crystal Crypt** (pracovní název, složka `krystalova-kobka`), autor **JJ**. 2D top-down roguelite
střílečka: Phaser 3 + TypeScript strict + Vite + Vitest + zod. Obsah a ovládání popisuje `README.md`.

## Jak s uživatelem

- Odpovídat **česky** a jednoduše. Texty ve hře, data a dokumentace jsou **jen anglicky**, komentáře v kódu česky.
- Na jména a grafiku z cizích děl (anime, hry) dělat vlastní verze. Obrázky stažené z internetu jsou jen
  předloha pro styl, do hry nepatří.
- Stahování souborů (např. hudby) nejdřív odsouhlasit: název, zdroj, velikost.

## Poslední hotová věc: nový vzhled „temné fantasy“

Podle 24 obrázků od uživatele (leží v `~/Documents/projekty/crystal-crypt-itch/puvodni-verze`) je předělaná celá hra:

- **Postavy:** Sister Maren (id `paladin`, jeptiška s kladivem), Kael (`necromancer`), Mage (`mage`),
  Ragnvald (`viking`), Akio the Ronin (`swordsman`, samuraj).
- **Bossové – id zůstala stará kvůli savům a úspěchům:** `crypt_shaman` = Morgrath (smrťák),
  `rust_knight` = Fenrath (vlkodlak), `reactor_core` = Seraphel (anděl), dál `archmage`, `dread_knight`,
  `thorn_mother`, `ember_dragon`. Útoky se neměnily.
- **Nová monstra:** `mimic` (falešná odměnová truhla, šance `decor.mimicChance` 0.12 od hloubky 2),
  `flying_skull`, `red_ghost` (`phasing`), `assassin` (vrozený teleport), `wraith`,
  `fallen_crusader` (`frontShield`). `rust_gunner` se teď jmenuje Skull Cultist.
- **Světy:** Crystal Crypt, Overgrown Ruins, Blood Crypt.

Kde je grafika (vše kreslené v kódu):

| Soubor                          | Co v něm je                                                        |
| ------------------------------- | ------------------------------------------------------------------ |
| `src/art/painter.ts`            | kreslicí nástroj (tvary → automatické stíny a obrys)               |
| `src/art/darkArt.ts`            | 4 postavy, nepřátelé, bossové                                      |
| `src/art/stoneStyle.ts`         | Maren, mimik, truhly, kladivo, dlaždice světů, rekvizity, pochodně |
| `src/art/weaponArt.ts`          | ikony všech zbraní, hůlek a knih, každá zbraň vlastní (podle id)   |
| `src/art/itemArt.ts`            | střely, pickupy, doplňky (prsten, amulet)                          |
| `src/art/objectArt.ts`          | obchodník, podstavec, socha, oltář, kámen výzvy, věžička, zeď      |
| `src/art/sprites.ts`            | rozcestník id → sprite                                             |
| `src/ui/PlaceholderTextures.ts` | registrace textur; jednoduché efekty (záře, kruhy, jiskry)         |

`style-preview/` obsahuje snímky nového stylu. `backup-old-style.zip` je `src` + `tests` před předělávkou.

## Co zbývá

1. **Nový vzhled je hotový**, ve starém stylu nezbývá žádný předmět ani objekt. Přehledy: `style-preview/22-weapons.png`,
   `23-items.png`, `24-objects.png`. Nová zbraň v `weapons.json` potřebuje kresbu ve `weaponArt.ts` a její střela
   v `itemArt.ts`. Zásah nepřátelské střely = šířka textury bez 2 px obrysu, velikost hlídá test.
2. **Balanc nových monster** je jen odhad, uživatel ho má vyzkoušet a říct, co je moc silné.
3. Voda v ruinách není.
4. Nápad na zrychlení hry a počítadlo komb (×12 COMBO): uživatel chtěl zatím jen názor, **neimplementovat bez vyzvání**.
5. Co-op odložený. Konečný název hry není vybraný.

## Vydání

- **itch.io:** uživatel (`jj-lohi.itch.io/crystal-crypt`) stránku vyplňuje sám v Safari. Není potvrzené, že už je
  uložená nebo zveřejněná. Podklady: `itch/` a na Ploše `Crystal Crypt – nova verze`. Texty: `ITCH_PAGE.md`,
  `itch/description.html`. Viewport 1280 × 720, Kind of project = HTML, AI disclosure = Yes.
- Vzhled stránky: `itch/banner.png` a `itch/background.png` (barvy a nastavení na konci `ITCH_PAGE.md`).
- Nový ZIP: `npm run package` → `crystal-crypt-itch.zip`.
- **Žebříček (Supabase)** funguje, čtení i oprávnění k zápisu ověřené. Skutečný výsledek ze hry zatím nikdo neodeslal.
  Klíče jsou v `.env.local` (není v gitu). Když soubor chybí: Supabase → Project Settings → API, vzor v
  `.env.example`. Bez něj se sestaví verze jen s lokálním žebříčkem.

## Příkazy

`npm install`, `npm run dev` (port 5173), `npm test` (305 testů), `npm run lint`, `npm run build`.

## Na co si dát pozor

- **Save (localStorage, verze 9):** při změně formátu přidat migraci **ve stejné úpravě** jako zvýšení
  `SAVE_VERSION`. Dev server se mezi úpravami sám načte a rozbil by uloženou hru (už se to jednou stalo).
- Před zkoušením v prohlížeči zálohovat localStorage a pak ho vrátit, hraní přidává gemy a úspěchy.
- Ve vývoji je hra dostupná jako `window.__game`. Když je panel skrytý, snímky neběží: `g.loop.sleep()` a
  ručně `g.step(t, 16.67)`. Animace (tweens) běží podle skutečného času, mezi kroky je potřeba chvíli čekat.
- Projekt není v gitu. Prettier přeformátuje soubory, před textovou úpravou si ověřit přesné znění.
