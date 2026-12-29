import Phaser from 'phaser';
import { data } from '../data/DataRegistry';
import type { BuffDef } from '../data/schemas';
import { t } from '../i18n/i18n';
import type { UiKey } from '../i18n/strings';

interface BuffSelectData {
  choices: string[];
  title: string;
  onPick: (id: string) => void;
}

const CATEGORY: Record<BuffDef['category'], { name: UiKey; color: number; hex: string }> = {
  stat: { name: 'buff.cat.stat', color: 0x4f9dff, hex: '#4f9dff' },
  weapon: { name: 'buff.cat.weapon', color: 0xff9b3d, hex: '#ff9b3d' },
  defense: { name: 'buff.cat.defense', color: 0xb8bcc8, hex: '#b8bcc8' },
  economy: { name: 'buff.cat.economy', color: 0xffe066, hex: '#ffe066' },
  sustain: { name: 'buff.cat.sustain', color: 0x5fd068, hex: '#5fd068' },
};
const RARITY: Record<BuffDef['rarity'], UiKey> = {
  common: 'buff.rarity.common',
  rare: 'buff.rarity.rare',
  epic: 'buff.rarity.epic',
};

/** Overlay „vyber 1 ze 3 buffů“ mezi úrovněmi. Ovládání: 1/2/3 nebo klik. */
export class BuffSelectScene extends Phaser.Scene {
  constructor() {
    super('BuffSelect');
  }

  create(d: BuffSelectData): void {
    const reg = data();
    const { width: w, height: h } = this.scale;
    const font = { fontFamily: 'monospace', color: '#ffffff' };
    const buffs = d.choices.map((id) => reg.buff(id));
    let picked = false;
    const pick = (i: number) => {
      const b = buffs[i];
      if (!b || picked) return;
      picked = true;
      d.onPick(b.id);
    };

    this.add.rectangle(0, 0, w, h, 0x06060c, 0.92).setOrigin(0);
    this.add
      .text(w / 2, 90, d.title, { ...font, fontSize: '26px', color: '#aaaaaa' })
      .setOrigin(0.5);
    this.add
      .text(w / 2, 145, t('buff.title'), { ...font, fontSize: '52px', color: '#ffe14d' })
      .setOrigin(0.5);

    const cardW = 400;
    const cardH = 400;
    const gap = 36;
    const x0 = w / 2 - ((buffs.length - 1) * (cardW + gap)) / 2;
    buffs.forEach((b, i) => {
      const cat = CATEGORY[b.category];
      const x = x0 + i * (cardW + gap);
      const y = h / 2 + 60;
      const wrap = { wordWrap: { width: cardW - 48 } };
      const bg = this.add
        .rectangle(0, 0, cardW, cardH, 0x17162a)
        .setStrokeStyle(b.rarity === 'epic' ? 5 : 3, b.rarity === 'epic' ? 0xb36bff : cat.color);
      const band = this.add.rectangle(0, -cardH / 2 + 22, cardW, 44, cat.color, 0.25);
      const head = this.add
        .text(
          0,
          -cardH / 2 + 22,
          `${i + 1}  ·  ${b.forCharacters.length ? '★ ' + reg.character(b.forCharacters[0]!).name : t(cat.name)}  ·  ${t(RARITY[b.rarity])}`,
          {
            ...font,
            fontSize: '17px',
            color: cat.hex,
          },
        )
        .setOrigin(0.5);
      const name = this.add
        .text(0, -cardH / 2 + 80, b.name, { ...font, fontSize: '30px' })
        .setOrigin(0.5);
      const desc = this.add
        .text(-cardW / 2 + 24, -cardH / 2 + 125, b.description, {
          ...font,
          ...wrap,
          fontSize: '19px',
          color: '#dddddd',
        })
        .setOrigin(0, 0);
      const syn = this.add
        .text(-cardW / 2 + 24, cardH / 2 - 110, t('buff.synergy', { text: b.synergy }), {
          ...font,
          ...wrap,
          fontSize: '15px',
          color: '#9fd3ff',
        })
        .setOrigin(0, 0);
      const card = this.add
        .container(x, y, [bg, band, head, name, desc, syn])
        .setAlpha(0)
        .setScale(0.9);
      this.tweens.add({
        targets: card,
        alpha: 1,
        scale: 1,
        delay: i * 90,
        duration: 220,
        ease: 'Back.easeOut',
      });
      bg.setInteractive({ useHandCursor: true })
        .on('pointerover', () => card.setScale(1.04))
        .on('pointerout', () => card.setScale(1))
        .on('pointerdown', () => pick(i));
    });

    this.add
      .text(w / 2, h - 50, t('buff.hint'), {
        ...font,
        fontSize: '20px',
        color: '#8a8a99',
      })
      .setOrigin(0.5);

    const kb = this.input.keyboard!;
    // Krátká prodleva, ať omylem nevybereš kartu ještě drženou klávesou.
    this.time.delayedCall(300, () => {
      ['ONE', 'TWO', 'THREE'].forEach((k, i) => kb.on(`keydown-${k}`, () => pick(i)));
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => kb.removeAllListeners());
  }
}
