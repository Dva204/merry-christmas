# Galaxy Christmas Tree

An interactive 3D galaxy particle Christmas tree built with **Three.js (WebGL2 GLSL ES 3.00)** and **MediaPipe Hands**. It features a spiral-growth intro animation, theme switching, editable winter wishes with particle-text fireworks, built-in Christmas music with real firework sound effects, a 3D circular gilded photo gallery, QR code sharing, and webcam hand gesture control.

- **Live Demo (GitHub Pages)**: https://zwxll.github.io/galaxy-christmas-tree/
- **Author & Tutorials**: Douyin ID **`Vvxxx1223`**

## Previews

| Galaxy Tree & Fireworks | Custom Particle-Text Wishes |
| :---: | :---: |
| <img src="./docs/images/preview-tree-fireworks.jpg" alt="Galaxy Tree & Fireworks" width="420" /> | <img src="./docs/images/preview-blessing-text.jpg" alt="Custom Particle-Text Wishes" width="420" /> |

| 3D Photo Particle Fireworks | Nebula Scatter & Gilded Photo Gallery |
| :---: | :---: |
| <img src="./docs/images/preview-photo-fireworks.jpg" alt="3D Photo Particle Fireworks" width="420" /> | <img src="./docs/images/preview-nebula-gallery.jpg" alt="Nebula Scatter & Gilded Photo Gallery" width="420" /> |

## Key Features

- **Spiral-Growth Intro & Lightweight HDR Bloom**: 87,000+ layered galaxy particles (12 concentric base rings, 4-arm nebula disc, spiral ribbons, tassels, cross-star flares, snowflakes, shooting stars, and SDF 5-point star) with a lightweight 1/4-resolution 3-pass bloom for smooth frame rates.
- **4 Galaxy Themes**: Smoothly transition between Classic Emerald, Rose Gold Galaxy, Aurora Ice, and Violet Nebula.
- **Built-in Christmas Music & Real Firework SFX**:
  - 3 switchable built-in tracks (`🔔 Jingle Bells Pop` / `✨ Silent Night Starlight` / `🎄 We Wish You Swing`) synthesized with glockenspiel bells, warm pad triads, and sleigh bell shakers.
  - Real recorded stereo firework launch, burst, and crackle MP3 samples, plus synthesized UI SFX (flip, scatter, gather, theme switch).
  - Auto-enabled by default, starts after the first rendered frame, and supports iOS silent-switch playback sessions and WeChat WebView unlocking.
- **Photo Particle Fireworks & Custom Blessing Text**:
  - Trigger via the "Fireworks" button or the `3 → 2 → 1` hand gesture countdown.
  - Uploaded photos bloom one by one into 3D particle fireworks (single centered, side-by-side pairs, and multi-photo mobile groups); without photos, it displays your custom sender name and firework blessing text.
- **Editable Winter Wishes**: Click the top-left title to edit the greeting directly, or open "Wishes" in the toolbar to customize the intro message, sender name, and firework text (saved in `localStorage`).
- **Standalone 3D Circular Photo Gallery**: Upload up to 25 photos (stored in IndexedDB with sRGB normalization). Hidden in Tree mode to keep the silhouette clean; appears as floating gilded medallions in Nebula mode (click, press `G`, or pinch to inspect).
- **QR Code Cloud Sharing & Poster Export**: Share your tree with selected photos or text-only wishes, generate a QR poster, and manage or revoke your shares from the same browser.
- **Webcam Hand Gesture Control (zero-copy preview + collapsible HUD)**:
  - ✊ **Fist**: Form the Christmas tree
  - 🖐 **Open Palm**: Scatter into 3D nebula & photo gallery
  - 🤏 **Pinch**: Grab/release a photo with the golden reticle (or scatter sparks when no photo is targeted)
  - **3 → 2 → 1**: Hold up index, middle, and ring fingers, then fold ring and middle sequentially to trigger fireworks
  - 👋 **Move & Depth**: Smooth relative rotation and distance-based zoom
- **Mobile Landscape & Immersive View**: One-tap landscape/fullscreen toggle on mobile; tapping the canvas toggles the corner controls.

## Controls & Shortcuts

| Action | Description |
| --- | --- |
| Drag / Swipe | Rotate 3D view |
| Scroll / Pinch | Zoom in / out |
| Click / Tap Canvas | Scatter 3D sparks & ripple (toggles controls on mobile) |
| `Space` | Pause / resume auto-rotation |
| `I` | Replay intro animation |
| `X` / `2` | Toggle Tree ↔ Nebula mode |
| `T` / `1` | Return to Tree mode |
| `G` / `Esc` | Focus nearest photo (or open manager) / exit focus or stop fireworks |
| `M` | Toggle music & sound effects |
| `N` | Switch built-in Christmas track |
| `R` / `F` / `H` | Reset view / toggle fullscreen / hide or show toolbar |

## Local Development

```bash
npm install
npm run dev
```

Tests and production build:

```bash
npm test
npm run build
```

See [Supabase Setup](./supabase/README.md) for configuring the sharing backend.

## Open Source & Attribution

- Enjoy this open-source project? Give it a **Star ⭐** to show support!
- For demos and detailed tutorials, follow the author on Douyin: **`Vvxxx1223`**.
- **Original Work Notice**: Code and visual/interaction design are created by the original author. If you remix, repost, or feature this project, please credit the original GitHub repository and Douyin ID `Vvxxx1223`. Removing attribution, reselling, or unauthorized commercial use is prohibited.

## Support the Author

If this project brought winter warmth and joy to you or someone special, feel free to support the author's work:

<p align="center">
  <img src="./docs/images/support-alipay.jpg" alt="Support author Alipay QR code" width="260" />
</p>
