# Gesture-Driven Particle Manipulator

This is a simple web experiment built to explore real-time hand tracking using MediaPipe in a browser environment. It maps hand gestures to a canvas-based particle system, allowing for basic interaction like attraction, repulsion, and swirling effects.

This project was created primarily for fun and learning purposes to understand how to integrate computer vision libraries with HTML5 Canvas. It is a straightforward demonstration of these technologies working together, not a complex physics engine or a production-ready application.

## Features

- Real-time hand tracking using MediaPipe Hands.
- Canvas-based particle system with thousands of particles.
- Interactive modes:
  - Auto: Context-aware behavior based on hand state.
  - Attract/Repel: Particles move towards or away from hands.
  - Cluster: Particles group together based on pinch gestures.
  - Wave: Generates wave-like patterns based on hand proximity.
  - Vortex: Creates a swirling effect around the hand center.
- Configurable particle count and trail effects.
- visual feedback with hand skeleton overlay.

## Tech Stack

- TypeScript
- Vite
- MediaPipe Hands (via @mediapipe/hands)
- HTML5 Canvas API

## Setup and Running

1. Clone the repository or download the source.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open the provided local URL in your browser.
5. Allow camera access when prompted to enable hand tracking.

## Building

To create a production build:

```bash
npm run build
```

The output will be in the `dist` directory.
