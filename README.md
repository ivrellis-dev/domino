# Domino Cascade XR

A spatial tabletop domino physics game built with **XR Blocks**, **Three.js**, and **Rapier3D** physics. Play in the desktop simulator or in WebXR on Android XR and Meta Quest headsets.

## Features

- **Drag-to-Draw Domino Paths**: Click to place individual tiles or hold and drag across the walnut-and-felt table to automatically lay smooth, evenly spaced curves.
- **Real-Time Rapier3D Physics**: Crisp rigid-body domino collisions, momentum transfer, obstacle bounces, and chain reactions.
- **6 Built-in Layouts & Challenges**:
  - *S-Curve Run* (warmup run)
  - *Twin Split* (Y-branch hitting two Goal Bells)
  - *Spiral Vortex* (40-tile inward spiral)
  - *Gap Bridge Puzzle* (build a bridge past a barrier to reach the bell)
  - *Pillar Slalom* (route around brass pillars)
  - *Blank Tabletop* (freeform sandbox)
- **3 Tile Finishes**: Classic Ivory, Obsidian & Gold, and Studio Pastel.
- **Procedural Audio & PBR Craft**: Synthesized Web Audio clacks and brass bell chimes with zero external asset dependencies.

## Controls

- **Place Mode**: Click on the table to drop a domino, or drag to draw a continuous path. Press `Q` / `E` or `R` to rotate single-tile angle.
- **Push Mode**: Click or pinch any standing domino to topple it, or press `Space` / click **Topple!** to strike the lead tile.
- **Erase Mode**: Click any placed domino to remove it (`Z` undoes the last tile).
- **Hide/Show Controls**: Press `H` or click the dock toggle at the bottom.

## Local Development

```bash
npm install
npm run dev
```

## GitHub Pages Deployment

This repository includes `.github/workflows/deploy.yml` and builds with `--base=./` so it runs cleanly on GitHub Pages subpaths:

1. Push this repository to GitHub (`main` or `master` branch).
2. Open **Settings → Pages** in your GitHub repository and set **Source** to **GitHub Actions**.
3. Every push automatically type-checks, builds `dist/`, and publishes to GitHub Pages.
