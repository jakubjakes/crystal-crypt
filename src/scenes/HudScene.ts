import Phaser from 'phaser';
import { bus, type VitalsSnapshot } from '../core/EventBus';
import { data } from '../data/DataRegistry';
import type { MinimapView } from '../gen/Minimap';
import { drawMinimap } from '../ui/MinimapView';
import { t } from '../i18n/i18n';
import { iconScale, weaponTexture } from '../ui/itemTexture';

/**
 * HUD jako samostatná scéna nad RunScene (vlastní kamera bez zoomu => ostrý text).
 * Data dostává jen přes event bus – o hráči ani mapě nic přímo neví.
 * Stará se i o pauzu (Esc), protože pozastavená scéna běhu nečte vstup.
 */
export class HudScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private minimapG!: Phaser.GameObjects.Graphics;
  private labels!: Phaser.GameObjects.Text[];
  private weaponText!: Phaser.GameObjects.Text;
  private weaponSub!: Phaser.GameObjects.Text;
  private secondaryText!: Phaser.GameObjects.Text;
  private accIcons: Phaser.GameObjects.Image[] = [];
  private accText!: Phaser.GameObjects.Text;
  private weaponIcon!: Phaser.GameObjects.Image;
  private goldText!: Phaser.GameObjects.Text;
  private promptText!: Phaser.GameObjects.Text;
  private skillG!: Phaser.GameObjects.Graphics;
  private skillName!: Phaser.GameObjects.Text;
  private skillTime!: Phaser.GameObjects.Text;
  private skill2Name!: Phaser.GameObjects.Text;
  private skill2Time!: Phaser.GameObjects.Text;
  private statueText!: Phaser.GameObjects.Text;
  private bossText!: Phaser.GameObjects.Text;
  private debugText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private hurtBorder!: Phaser.GameObjects.Graphics;
  private pauseLayer!: Phaser.GameObjects.Container;
  private pauseInfo!: Phaser.GameObjects.Text;
  /** Potvrzení odchodu do menu (null = nezobrazeno). */
  private confirmLayer!: Phaser.GameObjects.Container;
  private last: VitalsSnapshot | null = null;
  private minimap: MinimapView | null = null;
  private runInfo = { seed: 0, levelLabel: '' };

  constructor() {
    super('Hud');
  }

  create(): void {
    const { width: w, height: h } = this.scale;
    const font = {
      fontFamily: 'monospace',
      fontSize: '18px',
      color: '#ffffff',
      stroke: '#000',
      strokeThickness: 4,
    };
    this.last = null;
    this.minimap = null;

    // Vinětace pod HUD prvky (tmavé okraje = víc pozornosti do středu).
    this.add.image(0, 0, 'vignette').setOrigin(0).setDisplaySize(w, h);
    this.g = this.add.graphics();
    this.minimapG = this.add.graphics();
    this.labels = [0, 1, 2].map((i) => this.add.text(50, 26 + i * 30, '', font).setOrigin(0, 0.5));
    // Panel zbraní vlevo dole: ikona v rámečku barvy rarity, jméno, cena, druhá zbraň.
    this.weaponIcon = this.add.image(70, h - 62, 'gun_rusty_pistol').setScale(4);
    this.weaponText = this.add.text(130, h - 92, '', { ...font, fontSize: '22px' });
    this.weaponSub = this.add.text(130, h - 64, '', {
      ...font,
      fontSize: '16px',
      color: '#bbbbbb',
    });
    this.secondaryText = this.add.text(130, h - 40, '', {
      ...font,
      fontSize: '16px',
      color: '#8a8a99',
    });
    // Doplňky nad panelem zbraní: amulet a dva prsteny (prázdný slot = tmavý obrys).
    this.accIcons = (['amulet', 'ring', 'ring'] as const).map((slot, i) =>
      this.add.image(40 + i * 34, h - 140, `acc_${slot}`).setScale(2.5),
    );
    this.accText = this.add
      .text(150, h - 140, '', { ...font, fontSize: '14px', color: '#aaaaaa' })
      .setOrigin(0, 0.5);
    this.goldText = this.add
      .text(54, 124, '', { ...font, fontSize: '20px', color: '#ffe066' })
      .setOrigin(0, 0.5);
    // Skill vpravo dole: kruhový ukazatel cooldownu.
    this.skillG = this.add.graphics();
    this.skillName = this.add
      .text(w - 110, h - 62, '', { ...font, fontSize: '16px', align: 'center' })
      .setOrigin(0.5, 0);
    this.skillTime = this.add
      .text(w - 110, h - 150, '', { ...font, fontSize: '26px' })
      .setOrigin(0.5);
    // Druhý skill (F) – menší kruh vlevo od hlavního.
    this.skill2Name = this.add
      .text(w - 250, h - 62, '', { ...font, fontSize: '14px', align: 'center' })
      .setOrigin(0.5, 0);
    this.skill2Time = this.add
      .text(w - 250, h - 135, '', { ...font, fontSize: '20px' })
      .setOrigin(0.5);
    this.bossText = this.add
      .text(w / 2, 64, '', { ...font, fontSize: '20px', color: '#ffb3b3' })
      .setOrigin(0.5, 0)
      .setVisible(false);
    this.debugText = this.add
      .text(w - 24, 210, '', { ...font, fontSize: '15px', color: '#9fffb0', align: 'right' })
      .setOrigin(1, 0)
      .setVisible(false);
    this.statueText = this.add.text(24, 156, '', { ...font, fontSize: '16px' }).setOrigin(0, 0.5);
    this.promptText = this.add
      .text(w / 2, h - 150, '', { ...font, fontSize: '24px' })
      .setOrigin(0.5)
      .setVisible(false);
    this.infoText = this.add.text(w / 2, 18, '', { ...font, fontSize: '22px' }).setOrigin(0.5, 0);
    this.toastText = this.add
      .text(w / 2, 120, '', { ...font, fontSize: '32px', color: '#ffe14d' })
      .setOrigin(0.5)
      .setAlpha(0);
    this.add
      .text(w / 2, h - 14, t('hud.escHint'), {
        ...font,
        fontSize: '14px',
        color: '#8a8a99',
      })
      .setOrigin(0.5, 1);

    // Červené problesknutí okraje obrazovky při zásahu hráče.
    this.hurtBorder = this.add.graphics().setAlpha(0);
    this.hurtBorder.lineStyle(28, 0xff0000, 0.55).strokeRect(0, 0, w, h);

    this.createPauseLayer(w, h, font);

    const offs = [
      bus.on('hud:vitals', (v) => {
        this.last = v;
      }),
      bus.on('minimap:update', (m) => {
        this.minimap = m;
        this.redrawMinimap();
      }),
      bus.on('run:info', (info) => {
        this.runInfo = info;
      }),
      bus.on('player:hit', () => {
        this.tweens.killTweensOf(this.hurtBorder);
        this.hurtBorder.setAlpha(1);
        this.tweens.add({ targets: this.hurtBorder, alpha: 0, duration: 300 });
      }),
      bus.on('hud:toast', ({ text }) => this.toast(text)),
      bus.on('hud:prompt', (p) => {
        this.promptText.setVisible(!!p);
        if (p) this.promptText.setText(p.text).setColor(p.color);
      }),
      bus.on('room:cleared', () => this.toast(t('hud.roomCleared'))),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((off) => off()));

    const onEsc = () => (this.confirmLayer.visible ? this.showConfirm(false) : this.togglePause());
    this.input.keyboard?.on('keydown-ESC', onEsc);
    // Nastavení z pauzy (N) a ladicí panel (F1).
    this.input.keyboard?.on('keydown-N', () => {
      if (this.scene.isPaused('Run') && !this.scene.isActive('Settings')) {
        this.scene.launch('Settings', { resume: null });
        this.scene.bringToTop('Settings'); // HUD je nahoře (bringToTop v RunScene) – nastavení musí nad něj
      }
    });
    this.input.keyboard?.on('keydown-M', () => {
      if (this.scene.isPaused('Run') && !this.scene.isActive('Settings')) this.showConfirm(true);
    });
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (this.confirmLayer.visible) this.quitToMenu();
    });
    this.input.keyboard?.on('keydown-F1', () => this.debugText.setVisible(!this.debugText.visible));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.off('keydown-ESC', onEsc),
    );

    // Teprve teď posloucháme – řekneme scéně běhu, ať nám pošle počáteční stav.
    bus.emit('hud:ready', {});
  }

  private createPauseLayer(
    w: number,
    h: number,
    font: Phaser.Types.GameObjects.Text.TextStyle,
  ): void {
    const bg = this.add.rectangle(0, 0, w, h, 0x000000, 0.7).setOrigin(0);
    const title = this.add
      .text(w / 2, h / 2 - 150, t('hud.pause'), { ...font, fontSize: '64px' })
      .setOrigin(0.5);
    this.pauseInfo = this.add
      .text(w / 2, h / 2 - 20, '', {
        ...font,
        fontSize: '22px',
        align: 'center',
        wordWrap: { width: 1000 },
      })
      .setOrigin(0.5);
    const controls = this.add
      .text(w / 2, h / 2 + 170, t('hud.controls'), {
        ...font,
        fontSize: '18px',
        color: '#cccccc',
        align: 'center',
      })
      .setOrigin(0.5);
    // Tlačítka (klik myší) i klávesy: Esc pokračovat, N nastavení, M odejít do menu.
    const buttons = [
      this.button(w / 2 - 260, h / 2 + 100, t('hud.continue'), '#9fe3ff', () => this.togglePause()),
      this.button(w / 2, h / 2 + 100, t('hud.settings'), '#ffffff', () => {
        this.scene.launch('Settings', { resume: null });
        this.scene.bringToTop('Settings');
      }),
      this.button(w / 2 + 260, h / 2 + 100, t('hud.quit'), '#ff8a8a', () => this.showConfirm(true)),
    ];
    this.pauseLayer = this.add
      .container(0, 0, [bg, title, this.pauseInfo, ...buttons, controls])
      .setVisible(false);

    // Potvrzení odchodu – běh se ukončí, gemy a žebříček se započítají.
    const dim = this.add.rectangle(0, 0, w, h, 0x000000, 0.7).setOrigin(0);
    const cbg = this.add
      .rectangle(w / 2, h / 2, 760, 260, 0x1a1020, 0.97)
      .setStrokeStyle(2, 0xff8a8a);
    const ctext = this.add
      .text(w / 2, h / 2 - 50, t('hud.quitConfirm'), {
        ...font,
        fontSize: '22px',
        align: 'center',
      })
      .setOrigin(0.5);
    this.confirmLayer = this.add
      .container(0, 0, [
        dim,
        cbg,
        ctext,
        this.button(w / 2 - 150, h / 2 + 70, t('hud.quitYes'), '#ff8a8a', () => this.quitToMenu()),
        this.button(w / 2 + 170, h / 2 + 70, t('hud.quitNo'), '#9fe3ff', () =>
          this.showConfirm(false),
        ),
      ])
      .setVisible(false);
  }

  /** Jednoduché textové tlačítko s rámečkem a zvýrazněním při najetí myší. */
  private button(
    x: number,
    y: number,
    label: string,
    color: string,
    onClick: () => void,
  ): Phaser.GameObjects.Text {
    const t = this.add
      .text(x, y, label, {
        fontFamily: 'monospace',
        fontSize: '20px',
        color,
        backgroundColor: '#00000088',
        padding: { x: 14, y: 8 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    t.on('pointerover', () => t.setBackgroundColor('#ffffff22'));
    t.on('pointerout', () => t.setBackgroundColor('#00000088'));
    t.on('pointerdown', () => {
      bus.emit('ui:click', {});
      onClick();
    });
    return t;
  }

  private showConfirm(on: boolean): void {
    this.confirmLayer.setVisible(on);
    this.pauseLayer.setVisible(!on && this.scene.isPaused('Run'));
  }

  private quitToMenu(): void {
    this.confirmLayer.setVisible(false);
    this.scene.resume('Run'); // aby scéna běhu mohla přejít na souhrn
    bus.emit('run:abandon', {});
  }

  private togglePause(): void {
    if (this.scene.isActive('Settings')) return; // Esc zavírá nastavení
    if (!this.scene.isActive('Run') && !this.scene.isPaused('Run')) return;
    if (this.scene.isPaused('Run')) {
      this.scene.resume('Run');
      this.pauseLayer.setVisible(false);
    } else {
      this.scene.pause('Run');
      // Seed je v pauze kvůli ladění a sdílení zajímavých map.
      const buffs = this.last?.buffs ?? [];
      this.pauseInfo.setText(
        t('hud.pauseInfo', {
          level: this.runInfo.levelLabel,
          seed: this.runInfo.seed,
          buffs: buffs.length ? buffs.join(', ') : '—',
        }),
      );
      this.pauseLayer.setVisible(true);
    }
  }

  /** HP lišta bosse nahoře uprostřed se značkou přechodu do fáze 2. */
  private drawBossBar(v: VitalsSnapshot): void {
    const b = v.boss;
    this.bossText.setVisible(!!b);
    if (!b) return;
    const g = this.g;
    const w = this.scale.width;
    const bw = 640;
    const x = w / 2 - bw / 2;
    const y = 94;
    g.fillStyle(0x000000, 0.6).fillRoundedRect(x - 8, y - 36, bw + 16, 64, 8);
    g.fillStyle(0x2a1216).fillRect(x, y, bw, 18);
    g.fillStyle(b.invulnerable ? 0x9a9aa8 : b.phase === 2 ? 0xff3b3b : 0xc8323a).fillRect(
      x,
      y,
      (bw * b.hp) / b.max,
      18,
    );
    g.fillStyle(0xffffff, 0.9).fillRect(x + bw * b.threshold - 1, y - 3, 2, 24); // přechod fází
    g.lineStyle(2, 0xffffff, 0.6).strokeRect(x, y, bw, 18);
    const phase = b.invulnerable ? t('hud.invulnerable') : t('hud.phase', { n: b.phase });
    this.bossText.setText(`${b.name}  ·  ${phase}`).setY(y - 30);
  }

  /** Kruhový ukazatel: plný = připraveno, výseč = dobíjení, zlatý = právě aktivní. */
  private drawSkill(v: VitalsSnapshot): void {
    const { width: w, height: h } = this.scale;
    const g = this.skillG;
    g.clear();
    this.drawRing(
      g,
      v.skill,
      w - 110,
      h - 150,
      44,
      this.skillName,
      this.skillTime,
      t('hud.skillKey'),
    );
    this.drawRing(g, v.skill2, w - 250, h - 135, 32, this.skill2Name, this.skill2Time, '[F]');
    // Úskok: malá lišta pod kruhy skillů.
    const rx = w - 330;
    const ry = h - 30;
    g.fillStyle(0x000000, 0.55).fillRoundedRect(rx - 4, ry - 4, 108, 12, 4);
    g.fillStyle(v.roll >= 1 ? 0x9fe3ff : 0x4f6b80).fillRect(rx, ry, 100 * Math.min(1, v.roll), 4);

    // Aktivní socha pod zlatem.
    if (v.statue) {
      g.fillStyle(0x000000, 0.55).fillRoundedRect(12, 144, 300, 26, 6);
      const col = Phaser.Display.Color.HexStringToColor(v.statue.color).color;
      g.fillStyle(col, 0.85).fillRect(16, 166, 292 * v.statue.readiness, 3);
      this.statueText.setText(v.statue.name).setColor(v.statue.color).setVisible(true);
    } else {
      this.statueText.setVisible(false);
    }
  }

  /** Kruhový ukazatel skillu: plný = připraveno, výseč = dobíjení, zlatý = právě běží. */
  private drawRing(
    g: Phaser.GameObjects.Graphics,
    sk: VitalsSnapshot['skill'],
    cx: number,
    cy: number,
    r: number,
    name: Phaser.GameObjects.Text,
    time: Phaser.GameObjects.Text,
    key: string,
  ): void {
    g.fillStyle(0x000000, 0.55).fillCircle(cx, cy, r + 6);
    g.fillStyle(0x222230).fillCircle(cx, cy, r);
    const ready = sk.charges > 0 && !sk.active;
    if (sk.active) {
      g.fillStyle(0xffc94d, 0.9).fillCircle(cx, cy, r);
    } else if (sk.readiness < 1 || !ready) {
      g.fillStyle(0x4f9dff, 0.8);
      g.slice(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sk.readiness, false).fillPath();
    } else {
      g.fillStyle(0x4f9dff).fillCircle(cx, cy, r);
    }
    g.lineStyle(3, ready ? 0xffffff : 0x6b6b80).strokeCircle(cx, cy, r);
    time.setText(sk.active ? sk.activeLeft.toFixed(1) : ready ? 'OK' : '');
    const charges = sk.maxCharges > 1 ? `  ×${sk.charges}` : '';
    name.setText(`${sk.name}${charges}\n${key}`).setColor(ready ? '#ffffff' : '#8a8a99');
  }

  private toast(text: string): void {
    this.tweens.killTweensOf(this.toastText);
    this.toastText.setText(text).setAlpha(1);
    this.tweens.add({ targets: this.toastText, alpha: 0, delay: 900, duration: 500 });
  }

  private redrawMinimap(): void {
    if (!this.minimap) return;
    drawMinimap(this.minimapG, this.minimap, this.scale.width - 20, 20);
  }

  override update(): void {
    const v = this.last;
    if (!v) return;
    const g = this.g;
    g.clear();
    // Panel se třemi lištami: HP (červená), štít (šedá), energie (modrá).
    g.fillStyle(0x000000, 0.55).fillRoundedRect(12, 8, 390, 98, 8);
    const bars: [number, number, number, string][] = [
      [v.hp, v.maxHp, 0xe5484d, 'HP'],
      [v.shield, v.maxShield, 0xb8bcc8, t('hud.shield')],
      [v.energy, v.maxEnergy, 0x3e8ef7, t('hud.energy')],
    ];
    bars.forEach(([cur, max, color, name], i) => {
      const y = 18 + i * 30;
      const w = max > 0 ? (160 * cur) / max : 0;
      // Zlatý rámeček se špičkou, lišta s odleskem a medailon s ikonou.
      g.fillStyle(0x15121f)
        .fillRect(221, y - 4, 168, 24)
        .fillTriangle(389, y - 1, 389, y + 17, 398, y + 8);
      g.fillStyle(0xc9963c)
        .fillRect(222, y - 3, 166, 22)
        .fillTriangle(388, y + 1, 388, y + 15, 395, y + 8);
      g.fillStyle(0x2c2a40).fillRect(225, y, 160, 16);
      g.fillStyle(color).fillRect(225, y, w, 16);
      g.fillStyle(0xffffff, 0.28).fillRect(225, y + 2, w, 3);
      g.fillStyle(0x000000, 0.22).fillRect(225, y + 11, w, 5);
      const cx = 32;
      const cy = y + 8;
      g.fillStyle(0xc9963c).fillCircle(cx, cy, 13);
      g.fillStyle(0x3a2a24).fillCircle(cx, cy, 10);
      g.fillStyle(color);
      if (i === 0)
        g.fillCircle(cx - 3, cy - 2, 4)
          .fillCircle(cx + 3, cy - 2, 4)
          .fillTriangle(cx - 7, cy, cx + 7, cy, cx, cy + 7);
      else if (i === 1)
        g.fillRect(cx - 5, cy - 6, 10, 7).fillTriangle(cx - 5, cy + 1, cx + 5, cy + 1, cx, cy + 7);
      else
        g.fillTriangle(cx, cy - 8, cx - 5, cy, cx + 5, cy).fillTriangle(
          cx,
          cy + 8,
          cx - 5,
          cy,
          cx + 5,
          cy,
        );
      this.labels[i]!.setText(`${name} ${Math.ceil(cur)}/${max}`);
    });

    // Zlato.
    g.fillStyle(0x000000, 0.55).fillRoundedRect(12, 108, 150, 32, 8);
    g.fillStyle(0xd9a420).fillCircle(34, 124, 9);
    g.fillStyle(0xffe066).fillCircle(34, 124, 6);
    this.goldText.setText(String(v.gold));

    // Aktivní zbraň v rámečku barvy rarity.
    const reg = data();
    const weapon = reg.weapon(v.weaponId);
    const rarityHex = reg.loot.rarityColors[weapon.rarity];
    const rarityColor = Phaser.Display.Color.HexStringToColor(rarityHex).color;
    const h = this.scale.height;
    g.fillStyle(0x000000, 0.55).fillRoundedRect(12, h - 104, 440, 92, 8);
    g.fillStyle(0x1b1a24).fillRect(26, h - 92, 88, 60);
    g.lineStyle(3, rarityColor).strokeRect(26, h - 92, 88, 60);
    this.weaponIcon.setTexture(weaponTexture(weapon));
    this.weaponIcon.setScale(iconScale(this.weaponIcon, 80, 54)); // velké zbraně se vejdou do rámečku
    this.weaponText.setText(weapon.name).setColor(rarityHex);
    const cost =
      weapon.energyCost > 0 ? t('hud.energyPerShot', { n: weapon.energyCost }) : t('common.free');
    this.weaponSub
      .setText(`${reg.loot.rarityNames[weapon.rarity]} · ${cost}`)
      .setColor(weapon.energyCost > v.energy ? '#ff6b6b' : '#bbbbbb');
    v.accessories.forEach((a, i) => {
      const icon = this.accIcons[i];
      if (!icon) return;
      if (a) icon.setTint(Phaser.Display.Color.HexStringToColor(a.color).color).setAlpha(1);
      else icon.setTint(0x444455).setAlpha(0.5);
    });
    const names = v.accessories.filter((a) => a).map((a) => a!.name);
    this.accText.setText(names.length ? names.join(' · ') : '');
    const second = v.secondaryWeaponId ? reg.weapon(v.secondaryWeaponId) : null;
    this.secondaryText.setText(second ? `[Q] ${second.name}` : t('hud.emptySlot'));
    if (second) this.secondaryText.setColor(reg.loot.rarityColors[second.rarity]).setAlpha(0.75);
    else this.secondaryText.setColor('#8a8a99').setAlpha(1);

    this.drawSkill(v);
    if (this.debugText.visible) {
      const d = v.debug;
      this.debugText.setText(
        `FPS ${Math.round(this.game.loop.actualFps)}\nplayer bullets ${d.playerBullets}\nenemy bullets ${d.enemyBullets}\nenemies ${d.enemies}\npickups ${d.pickups}${import.meta.env.DEV ? '\nF2 = stress test' : ''}`,
      );
    }
    this.drawBossBar(v);

    const enemies = v.enemiesAlive > 0 ? t('hud.enemies', { n: v.enemiesAlive }) : '';
    this.infoText.setText(
      v.levelLabel + enemies + t('hud.aim', { mode: v.autoAim ? 'AUTO' : t('hud.aimMouse') }),
    );
  }
}
