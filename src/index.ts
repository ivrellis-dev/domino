import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as xb from 'xrblocks';

import {DominoGame} from './DominoGame';

async function start() {
  const options = new xb.Options();
  options.physics.RAPIER = RAPIER;
  options.physics.fps = 60;
  options.enableHands();
  options.setAppTitle('Domino Cascade XR');
  options.setAppDescription(
    'Spatial tabletop domino physics game with drag-to-draw paths and challenge puzzles.',
  );

  xb.add(new DominoGame());
  await xb.init(options);
}

document.addEventListener('DOMContentLoaded', () => {
  void start();
});
