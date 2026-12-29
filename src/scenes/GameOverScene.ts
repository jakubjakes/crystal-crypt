import Phaser from 'phaser';
import type { RunState } from '../core/RunState';
import { data } from '../data/DataRegistry';
import { meta, persistMeta } from '../meta/MetaStore';
import { bankRun, computeGems, type RunResult } from '../meta/RunRewards';
import { isValidName, leaderboard, withTimeout } from '../meta/Leaderboard';
import { Button } from '../ui/Button';
import { getMusic } from '../systems/MusicSystem';
import { t } from '../i18n/i18n';

interface GameOverData {
  result: RunResult;
  levelLabel: string;
  characterId: string;
  durationSec: number;
  /** Stav pro oživení (null = nejde: už jednou oživen). */
  reviveState: RunState | null;
  /** Denní výzva má vlastní žebříček. */
  mode?: 'endless' | 'daily';
  day?: string | null;
}

/**
 * Konec běhu: shrnutí, zisk gemů a materiálů, případně oživení za gemy (jednou za běh).
 * Výsledek se do save připíše až při odchodu do lobby – při oživení běh pokračuje.
 */
export class GameOverScene extends Phaser.Scene {
  private banked = false;

  constructor() {
    super('GameOver');
  }

  create(d: GameOverData): void {
    this.banked = false;
    const reg = data();
    getMusic()?.play(reg.music.menu);
    const m = reg.balance.meta;
    const { width: w, height: h } = this.scale;
    this.cameras.main.setBackgroundColor('#120a0f');
    const font = { fontFamily: 'monospace', color: '#ffffff' };
    const r = d.result;
    const gems = computeGems(r, m);

    this.add
      .text(w / 2, 130, t('over.title'), {
        ...font,
        fontSize: '72px',
        color: '#ff4d4d',
      })
      .setOrigin(0.5);

    const lines = [
      t('over.line1', { level: d.levelLabel, kills: r.kills, bosses: r.bossesKilled }),
      t('over.line2', { gems, mats: t('mat.line', r.materials) }),
      t('over.line3'),
    ];
    lines.forEach((t, i) =>
      this.add
        .text(w / 2, 280 + i * 44, t, {
          ...font,
          fontSize: i === 1 ? '24px' : '20px',
          color: i === 1 ? '#9fe3ff' : i === 2 ? '#8a8a99' : '#ffffff',
        })
        .setOrigin(0.5),
    );

    const status = this.add
      .text(w / 2, h - 120, '', { ...font, fontSize: '18px', color: '#9fe3ff' })
      .setOrigin(0.5);
    let leaving = false;
    const toLobby = async () => {
      if (leaving) return;
      leaving = true;
      if (!this.banked) {
        this.banked = true;
        bankRun(meta(), r, m);
        persistMeta();
      }
      // Výsledek do žebříčku – až teď (při oživení běh pokračuje a zapsal by se dvakrát).
      let note: string;
      const name = meta().profile.name;
      if (isValidName(name)) {
        status.setText(t('over.saving'));
        try {
          await withTimeout(
            leaderboard().submit({
              name,
              depth: r.depth,
              character: d.characterId,
              kills: r.kills,
              durationSec: d.durationSec,
              mode: d.mode ?? 'endless',
              day: d.day ?? null,
            }),
            8000,
          );
          note = t('over.saved');
        } catch {
          note = t('over.saveFailed');
        }
      } else {
        note = t('over.noName');
      }
      this.scene.start('Lobby', { message: t('over.done', { gems, note }) });
    };

    // Oživení za gemy (jednou za běh) – platí se z gemů, které už máš.
    const cost = m.reviveCost;
    const canRevive = !!d.reviveState && meta().gems >= cost;
    if (d.reviveState) {
      new Button(
        this,
        w / 2 - 230,
        h - 200,
        t('over.revive', { n: cost }),
        () => this.revive(d.reviveState!, cost),
        {
          width: 400,
          height: 60,
          fontSize: 20,
          color: 0x2f4f6a,
          enabled: canRevive,
        },
      );
      if (!canRevive)
        this.add
          .text(w / 2 - 230, h - 155, t('over.have', { n: meta().gems }), {
            ...font,
            fontSize: '16px',
            color: '#8a8a99',
          })
          .setOrigin(0.5);
    }
    new Button(
      this,
      d.reviveState ? w / 2 + 230 : w / 2,
      h - 200,
      t('over.toLobby'),
      () => void toLobby(),
      {
        width: 400,
        height: 60,
        fontSize: 20,
        color: 0x2f6a3e,
      },
    );

    // Krátká prodleva, aby hráč omylem nepřeskočil obrazovku ještě drženou klávesou.
    this.time.delayedCall(400, () => {
      const kb = this.input.keyboard!;
      kb.once('keydown-ENTER', () => void toLobby());
      kb.once('keydown-R', () => void toLobby());
      if (canRevive) kb.once('keydown-O', () => this.revive(d.reviveState!, cost));
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.removeAllListeners(),
    );
  }

  private revive(state: RunState, cost: number): void {
    const s = meta();
    if (s.gems < cost) return;
    s.gems -= cost;
    persistMeta();
    this.scene.start('Run', state);
  }
}
