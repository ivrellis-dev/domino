import type {GameHudState, GameMode} from './types';

export interface DesktopHudCallbacks {
  onTopple: () => void;
  onReset: () => void;
  onUndo: () => void;
  onSetMode: (mode: GameMode) => void;
}

/**
 * Collapsible bottom-center desktop control dock that leaves the 3D tabletop
 * 100% unobstructed and hides cleanly with 'H' or the collapse toggle.
 */
export class DesktopHud {
  private root: HTMLDivElement;
  private drawer: HTMLDivElement;
  private toggleBtn: HTMLButtonElement;
  private statsEl: HTMLSpanElement;
  private statusEl: HTMLSpanElement;
  private hintEl: HTMLSpanElement;
  private modeBtns: Record<GameMode, HTMLButtonElement>;
  private collapsed = false;

  constructor(cb: DesktopHudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'domino-dock-wrapper';

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'domino-dock-toggle';
    this.toggleBtn.textContent = '▾ Hide Controls (H)';
    this.toggleBtn.addEventListener('click', () => this.setCollapsed(!this.collapsed));

    this.drawer = document.createElement('div');
    this.drawer.className = 'domino-dock';

    // Top telemetry row
    const topRow = document.createElement('div');
    topRow.className = 'domino-dock-row';

    this.statsEl = document.createElement('span');
    this.statsEl.className = 'domino-stats';
    this.statsEl.textContent = 'Toppled: 0 / 0';

    this.statusEl = document.createElement('span');
    this.statusEl.className = 'domino-status';
    this.statusEl.textContent = 'Ready';

    topRow.append(this.statsEl, this.statusEl);

    // Controls row
    const controlsRow = document.createElement('div');
    controlsRow.className = 'domino-dock-controls';

    const makeBtn = (
      label: string,
      className: string,
      onClick: () => void,
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className;
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    };

    const toppleBtn = makeBtn('Topple! (Space)', 'domino-btn domino-btn-primary', cb.onTopple);
    const resetBtn = makeBtn('Reset', 'domino-btn', cb.onReset);
    const undoBtn = makeBtn('Undo (Z)', 'domino-btn', cb.onUndo);

    const divider = document.createElement('span');
    divider.className = 'domino-divider';

    this.modeBtns = {
      place: makeBtn('Place', 'domino-btn', () => cb.onSetMode('place')),
      push: makeBtn('Push', 'domino-btn', () => cb.onSetMode('push')),
      erase: makeBtn('Erase', 'domino-btn', () => cb.onSetMode('erase')),
    };

    controlsRow.append(
      toppleBtn,
      resetBtn,
      undoBtn,
      divider,
      this.modeBtns.place,
      this.modeBtns.push,
      this.modeBtns.erase,
    );

    this.hintEl = document.createElement('span');
    this.hintEl.className = 'domino-hint';
    this.hintEl.textContent =
      'Drag on felt: Draw path • Click: Place / Push • Q/E: Rotate • H: Hide HUD';

    this.drawer.append(topRow, controlsRow, this.hintEl);
    this.root.append(this.toggleBtn, this.drawer);
    document.body.appendChild(this.root);
  }

  setCollapsed(collapsed: boolean) {
    this.collapsed = collapsed;
    this.drawer.classList.toggle('is-collapsed', collapsed);
    this.toggleBtn.textContent = collapsed
      ? '▴ Show Controls (H)'
      : '▾ Hide Controls (H)';
  }

  toggleCollapsed() {
    this.setCollapsed(!this.collapsed);
  }

  sync(state: GameHudState) {
    this.statsEl.textContent = `${state.levelName}  •  Toppled ${state.fallenCount}/${state.totalCount}  •  Bells ${state.bellsRung}/${state.bellsTotal}`;
    this.statusEl.textContent = state.statusText;
    this.statusEl.classList.toggle('is-complete', state.completed);
    this.hintEl.textContent = state.levelHint;

    for (const mode of ['place', 'push', 'erase'] as GameMode[]) {
      this.modeBtns[mode].classList.toggle('is-active', state.mode === mode);
    }
  }

  dispose() {
    this.root.remove();
  }
}
