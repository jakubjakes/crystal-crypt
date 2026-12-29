import Phaser from 'phaser';
import { data } from '../data/DataRegistry';
import type { CharacterDef } from '../data/schemas';
import { canCraft, craft, takeForgedWeapon } from '../meta/Forge';
import { meta, persistMeta } from '../meta/MetaStore';
import { applyUpgrades, buyUpgrade, ownedUpgrades } from '../meta/Upgrades';
import { Button } from '../ui/Button';
import { ACHIEVEMENTS } from '../meta/Achievements';
import { getMusic } from '../systems/MusicSystem';
import { t } from '../i18n/i18n';
import type { UiKey } from '../i18n/strings';
import { iconScale, weaponTexture } from '../ui/itemTexture';

type Tab = 'characters' | 'forge' | 'stats' | 'achievements';
const TABS: { id: Tab; label: UiKey }[] = [
  { id: 'characters', label: 'lobby.tabChars' },
  { id: 'forge', label: 'lobby.tabForge' },
  { id: 'stats', label: 'lobby.tabStats' },
  { id: 'achievements', label: 'lobby.tabAch' },
];

const FONT = { fontFamily: 'monospace', color: '#ffffff' };

/**
 * Lobby („obývák“) mezi běhy: výběr a vylepšování postav, kovárna, zahrada,
 * statistiky a galerie. Všechny změny se hned ukládají (persistMeta).
 */
export class LobbyScene extends Phaser.Scene {
  private tab: Tab = 'characters';
  private content: Phaser.GameObjects.Container | null = null;
  private header: Phaser.GameObjects.Container | null = null;
  private message = '';

  constructor() {
    super('Lobby');
  }

  create(d?: { message?: string }): void {
    this.cameras.main.setBackgroundColor('#0b0b12');
    getMusic()?.play(data().music.menu);
    this.message = d?.message ?? '';
    // Starý save může mít vybranou postavu, která už ve hře není.
    const s0 = meta();
    if (!data().balance.run.characters.includes(s0.selectedCharacter)) {
      s0.selectedCharacter = data().balance.run.character;
      persistMeta();
    }
    this.rebuild();

    const kb = this.input.keyboard!;
    TABS.forEach((t, i) =>
      kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR'][i]}`, () => this.setTab(t.id)),
    );
    kb.on('keydown-ENTER', () => this.startRun());
    kb.on('keydown-N', () => this.openSettings());
    kb.on('keydown-ESC', () => this.scene.start('MainMenu'));
    kb.on('keydown-LEFT', () => this.cycleCharacter(-1));
    kb.on('keydown-RIGHT', () => this.cycleCharacter(1));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => kb.removeAllListeners());
  }

  private setTab(t: Tab): void {
    this.tab = t;
    this.message = '';
    this.rebuild();
  }

  private say(msg: string): void {
    this.message = msg;
    this.rebuild();
  }

  private rebuild(): void {
    this.header?.destroy();
    this.content?.destroy();
    this.header = this.buildHeader();
    this.content = this.add.container(0, 0);
    switch (this.tab) {
      case 'characters':
        this.buildCharacters(this.content);
        break;
      case 'forge':
        this.buildForge(this.content);
        break;
      case 'stats':
        this.buildStats(this.content);
        break;
      case 'achievements':
        this.buildAchievements(this.content);
        break;
    }
  }

  // ---------------------------------------------------------------- hlavička + spodní lišta

  private buildHeader(): Phaser.GameObjects.Container {
    const { width: w, height: h } = this.scale;
    const s = meta();
    const c = this.add.container(0, 0);
    c.add(this.add.text(40, 28, t('game.title'), { ...FONT, fontSize: '40px', color: '#b06cff' }));
    c.add(
      this.add.text(42, 76, t('lobby.subtitle'), {
        ...FONT,
        fontSize: '18px',
        color: '#8a8a99',
      }),
    );

    // Gemy a materiály vpravo nahoře.
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.4).fillRoundedRect(w - 560, 24, 520, 64, 10);
    g.fillStyle(0x58c7ff)
      .fillTriangle(w - 530, 56, w - 518, 40, w - 506, 56)
      .fillTriangle(w - 530, 56, w - 506, 56, w - 518, 72);
    c.add(g);
    c.add(
      this.add
        .text(w - 495, 56, `${s.gems}`, { ...FONT, fontSize: '28px', color: '#9fe3ff' })
        .setOrigin(0, 0.5),
    );
    const mats = t('mat.line', s.materials);
    c.add(
      this.add
        .text(w - 380, 56, mats, { ...FONT, fontSize: '17px', color: '#cccccc' })
        .setOrigin(0, 0.5),
    );

    TABS.forEach((tab, i) => {
      c.add(
        new Button(this, 160 + i * 250, 130, t(tab.label), () => this.setTab(tab.id), {
          width: 230,
          height: 44,
          active: this.tab === tab.id,
        }),
      );
    });

    // Spodní lišta: co si bereš do běhu + start.
    const ch = data().character(s.selectedCharacter);
    const extras: string[] = [];
    if (s.forge.slot) extras.push(t('lobby.forged', { name: data().weapon(s.forge.slot).name }));
    c.add(
      this.add
        .text(
          40,
          h - 60,
          t('lobby.character', { name: ch.name }) +
            (extras.length ? '   ·   ' + extras.join('   ·   ') : ''),
          { ...FONT, fontSize: '18px', color: '#cccccc' },
        )
        .setOrigin(0, 0.5),
    );
    if (this.message)
      c.add(
        this.add
          .text(40, h - 100, this.message, { ...FONT, fontSize: '18px', color: '#ffe066' })
          .setOrigin(0, 0.5),
      );
    c.add(
      new Button(this, w - 190, h - 60, t('lobby.start'), () => this.startRun(), {
        width: 320,
        height: 56,
        fontSize: 22,
        color: 0x2f6a3e,
      }),
    );
    c.add(
      new Button(this, w - 450, h - 60, t('lobby.settings'), () => this.openSettings(), {
        width: 180,
        height: 56,
        fontSize: 18,
      }),
    );
    c.add(
      new Button(this, w - 650, h - 60, t('lobby.menu'), () => this.scene.start('MainMenu'), {
        width: 180,
        height: 56,
        fontSize: 18,
      }),
    );
    return c;
  }

  // ---------------------------------------------------------------- postavy

  private cycleCharacter(dir: number): void {
    if (this.tab !== 'characters') return;
    const ids = data().balance.run.characters;
    const s = meta();
    const i = ids.indexOf(s.selectedCharacter);
    s.selectedCharacter = ids[(i + dir + ids.length) % ids.length]!;
    persistMeta();
    this.rebuild();
  }

  private buildCharacters(c: Phaser.GameObjects.Container): void {
    const reg = data();
    const s = meta();
    const chars = reg.balance.run.characters.map((id) => reg.character(id));

    chars.forEach((ch, i) => {
      const y = 205 + i * 98; // 5 postav pod sebou
      const sel = ch.id === s.selectedCharacter;
      const bg = this.add
        .rectangle(230, y, 380, 88, sel ? 0x2a1f40 : 0x17162a)
        .setStrokeStyle(sel ? 4 : 2, sel ? 0xb06cff : 0x3d3952);
      bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        s.selectedCharacter = ch.id;
        persistMeta();
        this.rebuild();
      });
      c.add(bg);
      c.add(this.add.image(90, y, `char_${ch.id}`, 0).setScale(3)); // snímek 0 = postava v klidu
      c.add(this.add.text(140, y - 34, ch.name, { ...FONT, fontSize: '22px' }));
      const n = ownedUpgrades(s, ch.id).length;
      c.add(
        this.add.text(
          140,
          y - 4,
          `${ch.skill.name}\n${t('lobby.upgradesCount', { n, max: ch.upgrades.length })}`,
          {
            ...FONT,
            fontSize: '14px',
            color: '#9fd3ff',
          },
        ),
      );
    });

    this.buildCharacterDetail(c, reg.character(s.selectedCharacter));
  }

  private buildCharacterDetail(c: Phaser.GameObjects.Container, ch: CharacterDef): void {
    const s = meta();
    const owned = ownedUpgrades(s, ch.id);
    const up = applyUpgrades(ch, owned);
    const x = 470;
    const add = (stat: 'hp' | 'shield' | 'energy') =>
      ch.stats[stat] + up.modifiers.filter((m) => m.stat === stat).reduce((a, m) => a + m.value, 0);
    // Cooldown je násobek (vylepšení −15 % se násobí).
    const cdMul = up.modifiers
      .filter((m) => m.stat === 'skillCooldown')
      .reduce((a, m) => a * m.value, 1);
    const cd = Math.round(ch.skill.cooldown * cdMul * 10) / 10;
    const cd2 = Math.round(ch.skill2.cooldown * cdMul * 10) / 10;

    c.add(this.add.rectangle(x + 455, 410, 930, 520, 0x17162a).setStrokeStyle(2, 0x3d3952));
    c.add(this.add.text(x + 20, 166, ch.name, { ...FONT, fontSize: '22px' }));
    // Popis na vlastním řádku (dlouhý popis by jinak přetekl z panelu).
    c.add(
      this.add.text(x + 20, 196, ch.description, {
        ...FONT,
        fontSize: '15px',
        color: '#aaaaaa',
        wordWrap: { width: 890 },
      }),
    );
    c.add(
      this.add.text(
        x + 20,
        222,
        t('lobby.stats', {
          hp: add('hp'),
          shield: add('shield'),
          energy: add('energy'),
          crit: ch.stats.crit,
        }),
        { ...FONT, fontSize: '18px', color: '#ffe066' },
      ),
    );
    c.add(
      this.add.text(
        x + 20,
        246,
        t('lobby.skill', {
          name: up.character.skill.name,
          cd,
          desc: up.character.skill.description,
        }),
        { ...FONT, fontSize: '16px', color: '#9fd3ff', wordWrap: { width: 890 } },
      ),
    );
    c.add(
      this.add.text(
        x + 20,
        290,
        t('lobby.skill2', {
          name: up.character.skill2.name,
          cd: cd2,
          desc: up.character.skill2.description,
        }),
        {
          ...FONT,
          fontSize: '15px',
          color: '#9fd3ff',
          wordWrap: { width: 890 },
        },
      ),
    );
    if (ch.passive) {
      const state = up.passiveActive ? '' : t('lobby.passiveLocked');
      c.add(
        this.add.text(x + 20, 332, t('lobby.passive', { name: ch.passive.name, state }), {
          ...FONT,
          fontSize: '16px',
          color: up.passiveActive ? '#b8f0b8' : '#777788',
        }),
      );
    }

    c.add(
      this.add.text(x + 20, 358, t('lobby.upgrades'), {
        ...FONT,
        fontSize: '20px',
        color: '#b06cff',
      }),
    );
    ch.upgrades.forEach((u, i) => {
      const y = 400 + i * 54;
      const has = owned.includes(u.id);
      c.add(
        this.add.text(x + 20, y - 10, u.name, {
          ...FONT,
          fontSize: '18px',
          color: has ? '#5fd068' : '#ffffff',
        }),
      );
      if (u.description)
        c.add(
          this.add.text(x + 20, y + 12, u.description, {
            ...FONT,
            fontSize: '13px',
            color: '#8a8a99',
          }),
        );
      const label = has ? t('lobby.bought') : t('lobby.buy', { n: u.cost });
      c.add(
        new Button(
          this,
          x + 790,
          y,
          label,
          () => {
            const r = buyUpgrade(s, ch.id, u);
            if (r === 'ok') persistMeta();
            this.say(
              r === 'ok'
                ? t('lobby.boughtMsg', { name: u.name })
                : r === 'noGems'
                  ? t('lobby.noGems')
                  : t('lobby.owned'),
            );
          },
          { width: 240, height: 42, fontSize: 16, enabled: !has && s.gems >= u.cost },
        ),
      );
    });
  }

  // ---------------------------------------------------------------- kovárna

  private buildForge(c: Phaser.GameObjects.Container): void {
    const reg = data();
    const s = meta();
    const slot = s.forge.slot ? reg.weapon(s.forge.slot) : null;
    c.add(
      this.add.text(
        60,
        180,
        slot ? t('forge.slotFilled', { name: slot.name }) : t('forge.slotEmpty'),
        { ...FONT, fontSize: '18px', color: slot ? reg.loot.rarityColors[slot.rarity] : '#aaaaaa' },
      ),
    );
    c.add(
      this.add.text(60, 214, t('forge.matsHint'), { ...FONT, fontSize: '15px', color: '#8a8a99' }),
    );

    reg.recipes.forEach((r, i) => {
      const y = 280 + i * 76;
      const w = reg.weapon(r.weaponId);
      const check = canCraft(s, r);
      c.add(this.add.rectangle(700, y, 1280, 66, 0x17162a).setStrokeStyle(2, 0x3d3952));
      const icon = this.add.image(108, y, weaponTexture(w));
      c.add(icon.setScale(iconScale(icon, 88, 56)));
      c.add(
        this.add.text(160, y - 20, w.name, {
          ...FONT,
          fontSize: '20px',
          color: reg.loot.rarityColors[w.rarity],
        }),
      );
      c.add(
        this.add.text(
          160,
          y + 8,
          t('forge.weaponInfo', {
            rarity: reg.loot.rarityNames[w.rarity],
            dmg: w.damage,
            cost: w.energyCost,
          }),
          { ...FONT, fontSize: '14px', color: '#8a8a99' },
        ),
      );
      const m = r.materials;
      const have = s.materials;
      const col = (need: number, got: number) => (got >= need ? '' : '!');
      c.add(
        this.add
          .text(
            560,
            y,
            t('forge.cost', {
              mats: t('mat.line', {
                iron: m.iron + col(m.iron, have.iron),
                wood: m.wood + col(m.wood, have.wood),
                shard: m.shard + col(m.shard, have.shard),
              }),
              gems: r.gems,
            }),
            { ...FONT, fontSize: '16px', color: check === 'ok' ? '#ffffff' : '#aa8888' },
          )
          .setOrigin(0, 0.5),
      );
      const label =
        check === 'slotFull'
          ? t('forge.slotFull')
          : check === 'noMaterials'
            ? t('forge.noMats')
            : check === 'noGems'
              ? t('forge.noGems')
              : t('forge.craft');
      c.add(
        new Button(
          this,
          1220,
          y,
          label,
          () => {
            if (craft(s, r) === 'ok') {
              persistMeta();
              this.say(t('forge.crafted', { name: w.name }));
            }
          },
          { width: 200, height: 44, fontSize: 16, enabled: check === 'ok' },
        ),
      );
    });
  }

  // ---------------------------------------------------------------- zahrada

  // ---------------------------------------------------------------- úspěchy

  private buildAchievements(c: Phaser.GameObjects.Container): void {
    const reg = data();
    const got = meta().achievements.unlocked;
    c.add(
      this.add.text(60, 180, t('ach.count', { n: got.length, max: ACHIEVEMENTS.length }), {
        ...FONT,
        fontSize: '20px',
        color: '#ffe066',
      }),
    );
    ACHIEVEMENTS.forEach((a, i) => {
      const x = 60 + (i % 2) * 660;
      const y = 230 + Math.floor(i / 2) * 78;
      const has = got.includes(a.id);
      c.add(
        this.add
          .rectangle(x + 310, y + 28, 630, 68, has ? 0x1d2a1d : 0x17162a)
          .setStrokeStyle(2, has ? 0x5fd068 : 0x3d3952),
      );
      c.add(
        this.add.text(x + 14, y + 4, `${has ? '✓' : '○'}  ${t(`ach.${a.id}.name` as UiKey)}`, {
          ...FONT,
          fontSize: '19px',
          color: has ? '#5fd068' : '#ffffff',
        }),
      );
      c.add(
        this.add.text(x + 40, y + 28, t(`ach.${a.id}.desc` as UiKey), {
          ...FONT,
          fontSize: '14px',
          color: '#aaaaaa',
        }),
      );
      const unlock = a.reward.unlock;
      const rewardName = unlock
        ? ((
            reg.allWeapons().find((w) => w.id === unlock) ??
            reg.allAccessories().find((x) => x.id === unlock)
          )?.name ?? unlock)
        : '';
      const reward = unlock
        ? t('ach.rewardUnlock', { name: rewardName })
        : t('ach.rewardGems', { n: a.reward.gems ?? 0 });
      c.add(this.add.text(x + 40, y + 46, reward, { ...FONT, fontSize: '13px', color: '#c9a86a' }));
    });
  }

  // ---------------------------------------------------------------- statistiky a galerie

  private buildStats(c: Phaser.GameObjects.Container): void {
    const reg = data();
    const s = meta();
    const st = s.stats;
    const best = st.bestDepth === 0 ? '—' : t('stats.depth', { n: st.bestDepth });
    c.add(
      this.add.text(
        60,
        180,
        t('stats.line', { runs: st.runs, kills: st.kills, best, gems: st.gemsEarned }),
        {
          ...FONT,
          fontSize: '20px',
          color: '#ffe066',
        },
      ),
    );

    c.add(
      this.add.text(60, 230, t('stats.weapons'), { ...FONT, fontSize: '20px', color: '#b06cff' }),
    );
    reg.allWeapons().forEach((w, i) => {
      const known = s.discovered.weapons.includes(w.id) || w.tags.includes('starter');
      const x = 60 + (i % 4) * 330;
      const y = 270 + Math.floor(i / 4) * 32;
      c.add(
        this.add.text(x, y, known ? w.name : '???', {
          ...FONT,
          fontSize: '16px',
          color: known ? reg.loot.rarityColors[w.rarity] : '#444455',
        }),
      );
    });

    const top = 270 + Math.ceil(reg.allWeapons().length / 4) * 32 + 30;
    c.add(
      this.add.text(60, top, t('stats.foes'), {
        ...FONT,
        fontSize: '20px',
        color: '#b06cff',
      }),
    );
    const foes = [
      ...reg.allEnemies().map((e) => ({ id: e.id, name: e.name })),
      ...reg.allBosses().map((b) => ({ id: b.id, name: `★ ${b.name}` })),
    ];
    foes.forEach((e, i) => {
      const known = s.discovered.enemies.includes(e.id);
      const x = 60 + (i % 4) * 330;
      const y = top + 40 + Math.floor(i / 4) * 32;
      c.add(
        this.add.text(x, y, known ? e.name : '???', {
          ...FONT,
          fontSize: '16px',
          color: known ? '#ffffff' : '#444455',
        }),
      );
    });
  }

  private openSettings(): void {
    this.scene.launch('Settings', { resume: 'Lobby' });
    this.scene.pause();
  }

  // ---------------------------------------------------------------- start běhu

  private startRun(): void {
    const s = meta();
    // Kovaná zbraň se do běhu „spotřebuje“.
    const forged = takeForgedWeapon(s);
    persistMeta();
    this.scene.start('Run', { characterId: s.selectedCharacter, forgedWeapon: forged });
  }
}
