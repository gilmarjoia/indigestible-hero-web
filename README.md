# 🌽 The Indigestible Hero (Web/3D)

A premium, browser-based 3D endless runner built with **Three.js**. Navigate the human gastrointestinal tract as an indigestible corn kernel, dodging biological hazards through procedurally generated biomes.

![Game Preview](https://via.placeholder.com/800x450.png?text=The+Indigestible+Hero+Preview)

## ✨ Features

- **Stylized Graphics**: Custom GLSL Cel-Shading with Sobel edge-detection outlines for a "living comic" aesthetic.
- **Dynamic Difficulty (DDA)**: An intelligent system that listens to your performance (coins collected vs. near misses) and ramps up speed and obstacle density in real-time.
- **Procedural Biomes**: 
  - **Esôfago**: Dodge teeth and peristaltic waves.
  - **Estômago**: Navigate acid jets and food debris.
  - **Intestino Delgado**: Avoid shifting villi forests.
  - **Intestino Grosso**: Survive bacterial colonies and gas bursts.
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
- **Level Design**: JSON-based "Phase Chunks" in `public/chunks/` (copied to `dist/chunks/` by Vite on build) and loaded dynamically via `fetch`.
- **Save**: `SaveManager` (`src/core/SaveManager.js`) persists records in `localStorage` (keys with the `ih_` prefix).
- **Config**: `GameConfig` (`src/config/GameConfig.js`) centralizes characters, biomes and monetization flags, ready for the customization step.
- **Audio**: Procedural oscillators via `Web Audio API` (zero external asset dependencies).

## 🎮 Controls

- **PC**: `WASD` / `Arrows` to move/jump/slide. `Space` to jump. `P` or `Esc` to **Pause** (or the ⏸ button in the HUD).
- **Mobile**: Swipe Left/Right to switch lanes. Swipe Up to jump. Swipe Down to slide. Tap the ⏸ button to pause, tap "Paused" to resume.

---

*One corn. One gut. Zero mercy.*
