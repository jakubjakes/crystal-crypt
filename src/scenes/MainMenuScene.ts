import type { Board } from '../meta/Leaderboard';
import { dailyCharacter, dayKey } from '../core/Daily';
import Phaser from 'phaser';
import { data } from '../data/DataRegistry';
import { leaderboard, sanitizeName, withTimeout, type ScoreEntry } from '../meta/Leaderboard';
import { meta, persistMeta } from '../meta/MetaStore';
import { Button } from '../ui/Button';
import { getMusic } from '../systems/MusicSystem';
import { t } from '../i18n/i18n';

const FONT = { fontFamily: 'monospace', color: '#ffffff' };

/**
 * Hlavní menu: jméno hráče, tlačítko Hrát a žebříček (kdo se dostal nejhlouběji).
 * Jméno se píše do HTML <input> (Phaser DOM element) – pohodlnější než vlastní psaní.
 */
export class MainMenuScene extends Phaser.Scene {
  /** Který žebříček ukazujeme (zůstane při restartu scény). */
  private boardMode: 'endless' | 'daily' = 'endless';
  private board: Phaser.GameObjects.Container | null = null;
  private status!: Phaser.GameObjects.Text;
  private input$!: HTMLInputElement;

  constructor() {
    super('MainMenu');
  }

  create(): void {
    const { width: w, height: h } = this.scale;
    this.cameras.main.setBackgroundColor('#0b0b12');
    getMusic()?.play(data().music.menu);
    // Klávesy, které si běh „zabral“ (WASD, mezerník…), by jinak nešly psát do pole se jménem.
    this.input.keyboard?.disableGlobalCapture();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.keyboard?.enableGlobalCapture(),
    );

    this.add.text(80, 70, t('game.title'), { ...FONT, fontSize: '46px', color: '#b06cff' });
    this.add.text(84, 145, t('menu.subtitle'), {
      ...FONT,
      fontSize: '22px',
      color: '#9a9aa8',
    });

    // Jméno hráče.
    this.add.text(84, 240, t('menu.nameLabel'), {
      ...FONT,
      fontSize: '20px',
      color: '#cccccc',
    });
    const dom = this.add
      .dom(84, 280)
      .createFromHTML(
        '<input type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="' +
          t('menu.namePlaceholder') +
          '" ' +
          'style="width:360px;font:24px monospace;padding:10px 14px;background:#17162a;color:#fff;' +
          'border:2px solid #5b5674;border-radius:8px;outline:none" />',
      );
    dom.setOrigin(0, 0);
    const el = dom.node.querySelector('input');
    if (!el) throw new Error('Pole se jménem se nevytvořilo');
    this.input$ = el;
    this.input$.value = meta().profile.name;
    this.input$.addEventListener('input', () => {
      const clean = sanitizeName(this.input$.value);
      if (clean !== this.input$.value.trim()) this.input$.value = clean;
      meta().profile.name = clean;
      persistMeta();
    });
    this.input$.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') this.play();
    });

    this.add.text(84, 345, t('menu.nameHint'), {
      ...FONT,
      fontSize: '15px',
      color: '#77778a',
    });
    new Button(this, 270, 430, t('menu.play'), () => this.play(), {
      width: 380,
      height: 70,
      fontSize: 30,
      color: 0x2f6a3e,
    });
    // Denní výzva: stejná mapa a postava pro všechny, vlastní žebříček.
    const day = dayKey(new Date());
    const dailyChar = data().character(dailyCharacter(day, data().balance.run.characters));
    new Button(this, 270, 515, t('menu.daily'), () => this.playDaily(), {
      width: 380,
      height: 56,
      fontSize: 22,
      color: 0x6a4a1e,
    });
    this.add
      .text(270, 553, t('menu.dailyInfo', { day, name: dailyChar.name }), {
        ...FONT,
        fontSize: '14px',
        color: '#c9a86a',
      })
      .setOrigin(0.5, 0);
    new Button(this, 270, 610, t('common.settings'), () => this.openSettings(), {
      width: 380,
      height: 52,
      fontSize: 20,
    });
    // Titulky hudby (CC0 je nevyžaduje, ale autorům patří dík).
    const authors = [...new Set(data().music.tracks.map((t) => t.credit.author))].join(', ');
    // Autor hry (nad titulky hudby).
    this.add.text(84, h - 66, t('menu.author'), {
      ...FONT,
      fontSize: '16px',
      color: '#8a8a99',
    });
    this.add.text(84, h - 40, t('menu.music', { authors }), {
      ...FONT,
      fontSize: '14px',
      color: '#5a5a6a',
    });

    // Žebříček vpravo.
    this.add.rectangle(w - 420, h / 2 + 20, 760, 660, 0x17162a).setStrokeStyle(2, 0x3d3952);
    this.add.text(
      w - 780,
      75,
      this.boardMode === 'daily'
        ? t('menu.boardTitleDaily', { day: dayKey(new Date()) })
        : t('menu.boardTitle'),
      {
        ...FONT,
        fontSize: '26px',
        color: '#ffe066',
      },
    );
    this.status = this.add.text(w - 780, 115, '', { ...FONT, fontSize: '15px', color: '#8a8a99' });
    // Přepínač žebříčku: nekonečný sestup / dnešní denní výzva.
    (['endless', 'daily'] as const).forEach(
      (mode, i) =>
        new Button(
          this,
          w - 560 + i * 200,
          740,
          t(mode === 'endless' ? 'menu.boardEndless' : 'menu.boardDaily'),
          () => {
            this.boardMode = mode;
            this.scene.restart();
          },
          { width: 190, height: 40, fontSize: 16, active: this.boardMode === mode },
        ),
    );
    new Button(this, w - 140, 90, t('menu.refresh'), () => void this.loadBoard(), {
      width: 140,
      height: 40,
      fontSize: 16,
    });
    void this.loadBoard();
  }

  private play(): void {
    meta().profile.name = sanitizeName(this.input$.value);
    persistMeta();
    this.scene.start('Lobby');
  }

  private playDaily(): void {
    meta().profile.name = sanitizeName(this.input$.value);
    persistMeta();
    this.scene.start('Run', { daily: true });
  }

  private openSettings(): void {
    this.scene.launch('Settings', { resume: 'MainMenu' });
    this.scene.bringToTop('Settings');
    this.scene.pause();
  }

  private async loadBoard(): Promise<void> {
    const lb = leaderboard();
    this.status.setText(lb.kind === 'online' ? t('menu.boardLoading') : t('menu.boardLocal'));
    let rows: ScoreEntry[] = [];
    try {
      const board: Board =
        this.boardMode === 'daily'
          ? { mode: 'daily', day: dayKey(new Date()) }
          : { mode: 'endless' };
      rows = await withTimeout(lb.top(15, board), 10_000);
      if (lb.kind === 'online') this.status.setText(t('menu.boardOnline'));
    } catch (err) {
      this.status.setText(
        t('menu.boardError', { err: err instanceof Error ? err.message : String(err) }),
      );
    }
    if (!this.sys.isActive() && !this.sys.isPaused()) return; // scéna mezitím skončila
    this.renderBoard(rows);
  }

  private renderBoard(rows: ScoreEntry[]): void {
    this.board?.destroy();
    const { width: w } = this.scale;
    const c = this.add.container(0, 0);
    const x0 = w - 780;
    const head = { ...FONT, fontSize: '17px', color: '#8a8a99' };
    c.add(this.add.text(x0, 160, '#', head));
    c.add(this.add.text(x0 + 50, 160, t('menu.colName'), head));
    c.add(this.add.text(x0 + 300, 160, t('menu.colDepth'), head));
    c.add(this.add.text(x0 + 410, 160, t('menu.colChar'), head));
    c.add(this.add.text(x0 + 600, 160, t('menu.colKills'), head));
    if (rows.length === 0)
      c.add(
        this.add.text(x0, 210, t('menu.boardEmpty'), {
          ...FONT,
          fontSize: '20px',
          color: '#aaaaaa',
        }),
      );
    const me = meta().profile.name;
    const reg = data();
    rows.forEach((r, i) => {
      const y = 200 + i * 36;
      const color =
        i === 0
          ? '#ffd24a'
          : i === 1
            ? '#d8dde6'
            : i === 2
              ? '#d99a5a'
              : r.name === me
                ? '#9fe3ff'
                : '#ffffff';
      const charName = (() => {
        try {
          return reg.character(r.character).name;
        } catch {
          return r.character; // postava z novější verze hry
        }
      })();
      // Jména jsou cizí data – Phaser Text je vykreslí jako prostý text (žádné HTML).
      c.add(this.add.text(x0, y, `${i + 1}.`, { ...FONT, fontSize: '19px', color }));
      c.add(this.add.text(x0 + 50, y, r.name, { ...FONT, fontSize: '19px', color }));
      c.add(this.add.text(x0 + 300, y, String(r.depth), { ...FONT, fontSize: '19px', color }));
      c.add(this.add.text(x0 + 410, y, charName, { ...FONT, fontSize: '19px', color }));
      c.add(this.add.text(x0 + 600, y, String(r.kills), { ...FONT, fontSize: '19px', color }));
    });
    this.board = c;
  }
}
