import * as xb from 'xrblocks';
import {LEVEL_ORDER, LEVELS} from './levels';
import type {GameHudState, GameMode, LevelId, TileTheme} from './types';

export interface SpatialUiCallbacks {
  onSelectLevel: (levelId: LevelId) => void;
  onSetMode: (mode: GameMode) => void;
  onSetTheme: (theme: TileTheme) => void;
  onTopple: () => void;
  onReset: () => void;
  onUndo: () => void;
  onClear: () => void;
  onToggleSound: (enabled: boolean) => void;
  onToggleAutoDraw: (enabled: boolean) => void;
}

export interface SpatialControlPanel {
  card: xb.UICard;
  sync: (state: GameHudState) => void;
}

export function createDominoControlCard(
  cb: SpatialUiCallbacks,
): SpatialControlPanel {
  const titleText = new xb.UIText({
    text: 'Domino Cascade',
    style: {fontSize: 28, fontWeight: 'bold', color: '#f8fafc'},
  });

  const statsText = new xb.UIText({
    text: 'Toppled: 0 / 0  |  Bells: 0 / 1',
    style: {fontSize: 17, color: '#cbd5e1'},
  });

  const statusText = new xb.UIText({
    text: 'Ready to cascade',
    style: {fontSize: 16, color: '#fbbf24'},
  });

  const levelDropdown = new xb.UIDropdown({
    ariaLabel: 'Select level',
    options: LEVEL_ORDER.map((id) => ({
      value: id,
      label: LEVELS[id].name,
    })),
    value: 'scurve',
    style: {width: '100%'},
    onChange: (value) => {
      if (value) cb.onSelectLevel(value as LevelId);
    },
  });

  const placeBtn = new xb.UIButton({
    label: 'Place',
    style: {flexGrow: 1, fontSize: 16},
    onClick: () => cb.onSetMode('place'),
  });
  const pushBtn = new xb.UIButton({
    label: 'Push',
    style: {flexGrow: 1, fontSize: 16},
    onClick: () => cb.onSetMode('push'),
  });
  const eraseBtn = new xb.UIButton({
    label: 'Erase',
    style: {flexGrow: 1, fontSize: 16},
    onClick: () => cb.onSetMode('erase'),
  });

  const toppleBtn = new xb.UIButton({
    label: 'Topple!',
    style: {
      flexGrow: 1,
      fontSize: 18,
      backgroundColor: '#d97706',
      color: '#ffffff',
    },
    onClick: () => cb.onTopple(),
  });
  const resetBtn = new xb.UIButton({
    label: 'Reset',
    style: {flexGrow: 1, fontSize: 17},
    onClick: () => cb.onReset(),
  });

  const undoBtn = new xb.UIButton({
    label: 'Undo',
    style: {flexGrow: 1, fontSize: 16},
    onClick: () => cb.onUndo(),
  });
  const clearBtn = new xb.UIButton({
    label: 'Clear',
    style: {flexGrow: 1, fontSize: 16},
    onClick: () => cb.onClear(),
  });

  const themeDropdown = new xb.UIDropdown({
    ariaLabel: 'Tile finish',
    options: [
      {value: 'ivory', label: 'Finish: Classic Ivory'},
      {value: 'obsidian', label: 'Finish: Obsidian Gold'},
      {value: 'pastel', label: 'Finish: Studio Pastel'},
    ],
    value: 'ivory',
    style: {width: '100%'},
    onChange: (value) => {
      if (value) cb.onSetTheme(value as TileTheme);
    },
  });

  const autoDrawToggle = new xb.UIToggle({
    ariaLabel: 'Drag path draw',
    checked: true,
    onChange: (checked) => cb.onToggleAutoDraw(checked),
  });

  const soundToggle = new xb.UIToggle({
    ariaLabel: 'Sound effects',
    checked: true,
    onChange: (checked) => cb.onToggleSound(checked),
  });

  const card = new xb.UICard({
    size: {width: 0.48, height: 'auto'},
    manipulation: true,
    edge: true,
    style: {
      flexDirection: 'column',
      gap: 12,
      padding: 20,
      backgroundColor: '#161b22',
      borderRadius: 22,
    },
    children: [
      titleText,
      statsText,
      statusText,
      levelDropdown,
      new xb.UIPanel({
        style: {width: '100%', flexDirection: 'row', gap: 8},
        children: [placeBtn, pushBtn, eraseBtn],
      }),
      new xb.UIPanel({
        style: {width: '100%', flexDirection: 'row', gap: 8},
        children: [toppleBtn, resetBtn],
      }),
      new xb.UIPanel({
        style: {width: '100%', flexDirection: 'row', gap: 8},
        children: [undoBtn, clearBtn],
      }),
      themeDropdown,
      new xb.UIPanel({
        style: {
          width: '100%',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        },
        children: [
          new xb.UIText({
            text: 'Drag Path Draw',
            style: {fontSize: 16, color: '#e2e8f0'},
          }),
          autoDrawToggle,
        ],
      }),
      new xb.UIPanel({
        style: {
          width: '100%',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        },
        children: [
          new xb.UIText({
            text: 'Sound Effects',
            style: {fontSize: 16, color: '#e2e8f0'},
          }),
          soundToggle,
        ],
      }),
    ],
  });

  const activeModeColor = '#2563eb';
  const idleModeColor = '#2d3748';

  const sync = (state: GameHudState) => {
    statsText.text = `Toppled: ${state.fallenCount} / ${state.totalCount}  |  Bells: ${state.bellsRung} / ${state.bellsTotal}`;
    statusText.text = state.statusText;
    statusText.style.color = state.completed ? '#34d399' : '#fbbf24';

    if (levelDropdown.value !== state.levelId) {
      levelDropdown.value = state.levelId;
    }
    if (themeDropdown.value !== state.theme) {
      themeDropdown.value = state.theme;
    }
    autoDrawToggle.checked = state.autoDraw;
    soundToggle.checked = state.soundEnabled;

    placeBtn.style.backgroundColor =
      state.mode === 'place' ? activeModeColor : idleModeColor;
    pushBtn.style.backgroundColor =
      state.mode === 'push' ? activeModeColor : idleModeColor;
    eraseBtn.style.backgroundColor =
      state.mode === 'erase' ? '#dc2626' : idleModeColor;
  };

  return {card, sync};
}
