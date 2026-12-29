import Phaser from 'phaser';
import { bus } from '../core/EventBus';
import { meta, persistMeta } from '../meta/MetaStore';
import type { Settings } from '../meta/SaveSystem';
import { sfx } from '../systems/AudioSystem';
import { Button } from '../ui/Button';
import { applyAudioSettings } from './PreloadScene';
import { t } from '../i18n/i18n';
import type { UiKey } from '../i18n/strings';

interface SettingsData {
  /** Scéna, která se má po zavření obnovit (lobby), nebo null (pauza v běhu). */
  resume: string | null;
}

const NUMBERS: Settings['damageNumbers'][] = ['normal', 'cumulative', 'off'];
const NUMBER_LABEL: Record<Settings['damageNumbers'], UiKey> = {
  normal: 'settings.numbers.normal',
  cumulative: 'settings.numbers.cumulative',
  off: 'common.off',
};

/** Nastavení: hlasitost, auto-aim, čísla poškození, otřesy kamery. Ukládá se hned. */
export class SettingsScene extends Phaser.Scene {
  private resumeKey: string | null = null;
  private layer: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Settings');
  }

  create(d: SettingsData): void {
    this.resumeKey = d.resume;
    this.build();
    const kb = this.input.keyboard!;
    // Klávesy až po chvilce: jinak by stejný stisk N/Esc, který nastavení otevřel,
    // ve stejném snímku nastavení hned zase zavřel.
    this.time.delayedCall(150, () => {
      kb.on('keydown-ESC', () => this.close());
      kb.on('keydown-N', () => this.close());
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => kb.removeAllListeners());
  }

  private change(fn: (s: Settings) => void): void {
    fn(meta().settings);
    persistMeta();
    applyAudioSettings();
    bus.emit('settings:changed', {});
    sfx('ui');
    this.build();
  }

  private build(): void {
    this.layer?.destroy();
    const { width: w, height: h } = this.scale;
    const s = meta().settings;
    const font = { fontFamily: 'monospace', color: '#ffffff' };
    const c = this.add.container(0, 0);
    c.add(this.add.rectangle(0, 0, w, h, 0x000000, 0.8).setOrigin(0).setInteractive()); // blokuje klikání pod sebou
    c.add(this.add.rectangle(w / 2, h / 2, 760, 600, 0x17162a).setStrokeStyle(3, 0xb06cff));
    c.add(
      this.add
        .text(w / 2, h / 2 - 255, t('common.settings'), { ...font, fontSize: '40px' })
        .setOrigin(0.5),
    );

    const pct = (v: number) => `${Math.round(v * 100)} %`;
    const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10) / 10;
    const rows: {
      label: string;
      value: string;
      minus?: () => void;
      plus?: () => void;
      toggle?: () => void;
    }[] = [
      {
        label: t('settings.master'),
        value: pct(s.masterVolume),
        minus: () => this.change((x) => (x.masterVolume = clamp(x.masterVolume - 0.1))),
        plus: () => this.change((x) => (x.masterVolume = clamp(x.masterVolume + 0.1))),
      },
      {
        label: t('settings.sfx'),
        value: pct(s.sfxVolume),
        minus: () => this.change((x) => (x.sfxVolume = clamp(x.sfxVolume - 0.1))),
        plus: () => this.change((x) => (x.sfxVolume = clamp(x.sfxVolume + 0.1))),
      },
      {
        label: t('settings.music'),
        value: pct(s.musicVolume),
        minus: () => this.change((x) => (x.musicVolume = clamp(x.musicVolume - 0.1))),
        plus: () => this.change((x) => (x.musicVolume = clamp(x.musicVolume + 0.1))),
      },
      {
        label: t('settings.autoAim'),
        value: s.autoAim ? t('common.on') : t('common.off'),
        toggle: () => this.change((x) => (x.autoAim = !x.autoAim)),
      },
      {
        label: t('settings.numbers'),
        value: t(NUMBER_LABEL[s.damageNumbers]),
        toggle: () =>
          this.change(
            (x) =>
              (x.damageNumbers = NUMBERS[(NUMBERS.indexOf(x.damageNumbers) + 1) % NUMBERS.length]!),
          ),
      },
      {
        label: t('settings.shake'),
        value: s.screenShake ? t('common.on') : t('common.off'),
        toggle: () => this.change((x) => (x.screenShake = !x.screenShake)),
      },
    ];
    rows.forEach((r, i) => {
      const y = h / 2 - 185 + i * 56;
      c.add(
        this.add.text(w / 2 - 330, y, r.label, { ...font, fontSize: '22px' }).setOrigin(0, 0.5),
      );
      c.add(
        this.add
          .text(w / 2 + 160, y, r.value, { ...font, fontSize: '22px', color: '#ffe066' })
          .setOrigin(0.5),
      );
      if (r.minus)
        c.add(
          new Button(this, w / 2 + 40, y, '−', r.minus, { width: 50, height: 44, fontSize: 24 }),
        );
      if (r.plus)
        c.add(
          new Button(this, w / 2 + 280, y, '+', r.plus, { width: 50, height: 44, fontSize: 24 }),
        );
      if (r.toggle)
        c.add(
          new Button(this, w / 2 + 300, y, t('settings.change'), r.toggle, {
            width: 110,
            height: 44,
            fontSize: 16,
          }),
        );
    });
    c.add(
      new Button(this, w / 2, h / 2 + 250, t('common.back'), () => this.close(), {
        width: 260,
        height: 52,
        fontSize: 20,
        color: 0x2f6a3e,
      }),
    );
    this.layer = c;
  }

  private close(): void {
    if (this.resumeKey) {
      this.scene.resume(this.resumeKey);
    }
    this.scene.stop();
  }
}
