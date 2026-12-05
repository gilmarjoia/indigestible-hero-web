# 🌽 The Indigestible Hero (Web/3D)

A premium, browser-based 3D endless runner built with **Three.js**. Navigate the human gastrointestinal tract as an indigestible corn kernel, dodging biological hazards through procedurally generated biomes.

![Game Preview](https://via.placeholder.com/800x450.png?text=The+Indigestible+Hero+Preview)

## ✨ Features

- **Stylized Graphics**: Custom GLSL Cel-Shading with Sobel edge-detection outlines for a "living comic" aesthetic.
- **Dynamic Difficulty (DDA)**: An intelligent system that listens to your performance (coins collected vs. near misses) and ramps up speed and obstacle density in real-time.
- **Procedural Biomes**: The full digestive journey — 6 phases, each with its own duration, colors, tunnel tint and obstacles (see table below). Completing the last phase ("Saída") wins the game.
  - **Boca** (20s): Dodge teeth and the tongue (low — jump over it!).
  - **Esôfago** (30s): Dodge teeth and peristaltic waves.
  - **Estômago** (30s): Navigate acid jets and food debris.
  - **Intestino Delgado** (35s): Avoid shifting villi forests.
  - **Intestino Grosso** (35s): Survive bacterial colonies and gas bursts.
  - **Saída** (20s): Light obstacles, lots of coins — escape to win!
- **Victory**: Finishing the "Saída" phase shows a victory screen (🏆) with distance, coins, score and records. The journey HUD shows which phase you are on (dots + "Fase X de 6 • Próxima: ...") and each phase's tip for a few seconds.
- **Save / Records**: Best distance, best score and total coins are saved in `localStorage` and shown on the main menu and the game-over screen.
- **One-Touch Controls**: Optimized for both mobile swipes and keyboard input.
- **Memory Efficient**: High-performance object pooling ensures 60 FPS even on mobile browsers.
- **Comic Death**: Slapstick "Game Over" animations and humor inspired by *Crash Bandicoot*.

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [npm](https://www.npmjs.com/)

### Installation

1. Clone the repository or download the source.
2. Navigate to the project folder:
   ```bash
   cd indigestible-hero-web
   ```
3. Install dependencies:
   ```bash
   npm install
   ```

### Running Locally

Start the development server with Vite:
```bash
npm run dev
```
The game will be available at `http://localhost:5173`.

## 🛠️ Architecture

- **Rendering**: `Three.js` + Custom `ShaderMaterial` (GLSL).
- **Engine**: Modular ES6 classes for `GameManager`, `VariableManager` (DDA), and `ChunkManager`.
- **Level Design**: JSON-based "Phase Chunks" in `public/chunks/` (copied to `dist/chunks/` by Vite on build) and loaded dynamically via `fetch`. 42 chunks total: 8 per original biome (5 + 3 new) and 5 each for the new "Boca" and "Saída" phases. Every chunk leaves at least one lane free at any z.
- **Save**: `SaveManager` (`src/core/SaveManager.js`) persists records in `localStorage` (keys with the `ih_` prefix).
- **Config**: `GameConfig` (`src/config/GameConfig.js`) centralizes characters, biomes (sequence, duration, description, obstacle types, tunnel color) and monetization flags, ready for the customization step.
- **Audio**: Procedural oscillators via `Web Audio API` (zero external asset dependencies).

## 🎮 Controls

- **PC**: `WASD` / `Arrows` to move/jump/slide. `Space` to jump. `P` or `Esc` to **Pause** (or the ⏸ button in the HUD).
- **Mobile**: Swipe Left/Right to switch lanes. Swipe Up to jump. Swipe Down to slide. Tap the ⏸ button to pause, tap "Paused" to resume.

---

*One corn. One gut. Zero mercy.*
