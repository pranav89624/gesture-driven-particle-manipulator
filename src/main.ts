import "./style.css";
import { drawConnectors, drawLandmarks } from "@mediapipe/drawing_utils";
import {
  HAND_CONNECTIONS,
  type NormalizedLandmark,
  type NormalizedLandmarkList
} from "@mediapipe/hands";
import { ParticleSystem, type InteractionMode, type HandInfluence, type HandLandmark } from "./particleSystem";
import { startHandTracking } from "./handTracker";

type HandCenterState = {
  x: number;
  y: number;
  timestamp: number;
};

function requireElement<T extends Element>(value: T | null, message: string): T {
  if (!value) {
    throw new Error(message);
  }
  return value;
}

function requireCanvasContext<T extends CanvasRenderingContext2D>(
  ctx: T | null,
  message: string
): T {
  if (!ctx) {
    throw new Error(message);
  }
  return ctx;
}

const particleCanvas = requireElement(
  document.getElementById("particle-canvas") as HTMLCanvasElement | null,
  "Particle canvas is missing"
);
const overlayCanvas = requireElement(
  document.getElementById("hand-overlay") as HTMLCanvasElement | null,
  "Hand overlay canvas is missing"
);
const videoElement = requireElement(
  document.getElementById("input-video") as HTMLVideoElement | null,
  "Video element is missing"
);
const statusText = requireElement(
  document.getElementById("status-text"),
  "Status text element is missing"
);
const modeSelect = requireElement(
  document.getElementById("mode-select") as HTMLSelectElement | null,
  "Interaction mode select is missing"
);
const countSlider = requireElement(
  document.getElementById("count-slider") as HTMLInputElement | null,
  "Particle count slider is missing"
);
const trailSlider = requireElement(
  document.getElementById("trail-slider") as HTMLInputElement | null,
  "Trail slider is missing"
);

const particleCtx = requireCanvasContext(particleCanvas.getContext("2d"), "Particle canvas context unavailable");
const overlayCtx = requireCanvasContext(overlayCanvas.getContext("2d"), "Overlay canvas context unavailable");

const handStates: Map<number, HandCenterState> = new Map();
let controller: { stop: () => void } | null = null;
let currentHands: HandInfluence[] = [];

const resizeCanvases = () => {
  const { innerWidth, innerHeight } = window;
  particleCanvas.width = innerWidth * window.devicePixelRatio;
  particleCanvas.height = innerHeight * window.devicePixelRatio;
  particleCanvas.style.width = `${innerWidth}px`;
  particleCanvas.style.height = `${innerHeight}px`;

  overlayCanvas.width = particleCanvas.width;
  overlayCanvas.height = particleCanvas.height;
  overlayCanvas.style.width = `${innerWidth}px`;
  overlayCanvas.style.height = `${innerHeight}px`;

  particleSystem.resize(particleCanvas.width, particleCanvas.height);
};

const particleSystem = new ParticleSystem(particleCtx, 1400);
resizeCanvases();

// Debounce resize
let resizeTimeout: number;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimeout);
  resizeTimeout = window.setTimeout(resizeCanvases, 150);
});

particleSystem.setParticleCount(Number(countSlider.value));
particleSystem.setTrailStrength(Number(trailSlider.value));
particleSystem.setInteractionMode(modeSelect.value as InteractionMode);

// Visibility API to pause when tab is hidden
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    // Optional: Pause logic if needed, though RAF automatically pauses
    // We can explicitly stop heavy processing if we had any outside RAF
  }
});

function toHandInfluence(landmarks: NormalizedLandmarkList, index: number): HandInfluence {
  const canvasWidth = particleCanvas.width;
  const canvasHeight = particleCanvas.height;

  const converted: HandLandmark[] = landmarks.map((point: NormalizedLandmark) => ({
    x: point.x,
    y: point.y,
    z: point.z ?? 0
  }));

  const center = converted.reduce(
    (acc, point) => {
      acc.x += point.x;
      acc.y += point.y;
      acc.z += point.z;
      return acc;
    },
    { x: 0, y: 0, z: 0 }
  );

  center.x /= converted.length;
  center.y /= converted.length;
  center.z /= converted.length;

  const canvasX = (1 - center.x) * canvasWidth;
  const canvasY = center.y * canvasHeight;

  const now = performance.now();
  const previous = handStates.get(index);
  let velocity = 0;

  if (previous) {
    const dx = canvasX - previous.x;
    const dy = canvasY - previous.y;
    const dt = Math.max(16, now - previous.timestamp);
    velocity = Math.sqrt(dx * dx + dy * dy) / dt;
  }

  handStates.set(index, { x: canvasX, y: canvasY, timestamp: now });

  const thumbTip = converted[4];
  const indexTip = converted[8];
  const spread = thumbTip && indexTip ? Math.min(1, Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y) * 3.5) : 0.5;

  return {
    index,
    canvasX,
    canvasY,
    averageVelocity: velocity,
    spread,
    landmarks: converted
  };
}

function renderOverlay(hands: HandInfluence[]) {
  overlayCtx.save();
  overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

  for (const hand of hands) {
    const mirrored = hand.landmarks.map((point) => ({
      x: 1 - point.x,
      y: point.y,
      z: point.z
    }));

    drawConnectors(overlayCtx, mirrored, HAND_CONNECTIONS, {
      color: "rgba(108, 92, 231, 0.55)",
      lineWidth: 3
    });

    drawLandmarks(overlayCtx, mirrored, {
      color: "rgba(255, 255, 255, 0.65)",
      lineWidth: 1,
      radius: () => 3
    });
  }

  overlayCtx.restore();
}

function handleResults(results: { multiHandLandmarks?: NormalizedLandmarkList[] }) {
  const { multiHandLandmarks } = results;
  if (!multiHandLandmarks || multiHandLandmarks.length === 0) {
    currentHands = [];
    renderOverlay(currentHands);
    statusText.textContent = "Show your hand to interact";
    handStates.clear();
    return;
  }

  currentHands = multiHandLandmarks.map(toHandInfluence);
  const activeIndexes = new Set(currentHands.map((hand) => hand.index));
  for (const key of Array.from(handStates.keys())) {
    if (!activeIndexes.has(key)) {
      handStates.delete(key);
    }
  }
  renderOverlay(currentHands);
  statusText.textContent = `Tracking ${currentHands.length} hand${currentHands.length > 1 ? "s" : ""}`;
}

async function bootstrap() {
  if (!navigator.mediaDevices?.getUserMedia) {
    statusText.textContent = "Webcam access is not supported in this browser.";
    showNoWebcamOverlay("Webcam not supported");
    return;
  }

  statusText.textContent = "Waiting for camera permission…";

  try {
    controller = await startHandTracking(videoElement, {
      onResults: handleResults,
      onError: (error) => {
        statusText.textContent = error.message;
        showNoWebcamOverlay(error.message);
      }
    });
    statusText.textContent = "Move your hand to manipulate the particles";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to initialize hand tracking";
    statusText.textContent = message;
    showNoWebcamOverlay(message);
  }
}

function showNoWebcamOverlay(message: string) {
  const existing = document.querySelector(".no-webcam");
  if (existing) {
    existing.textContent = message;
    return;
  }

  const backdrop = document.createElement("div");
  backdrop.className = "no-webcam";
  backdrop.textContent = message;
  document.body.appendChild(backdrop);
}

modeSelect.addEventListener("change", (event) => {
  const value = (event.target as HTMLSelectElement).value as InteractionMode;
  particleSystem.setInteractionMode(value);
});

countSlider.addEventListener("input", (event) => {
  const value = Number((event.target as HTMLInputElement).value);
  particleSystem.setParticleCount(value);
});

trailSlider.addEventListener("input", (event) => {
  const value = Number((event.target as HTMLInputElement).value);
  particleSystem.setTrailStrength(value);
});

let lastTime = performance.now();

function animate(now: number) {
  const delta = now - lastTime;
  lastTime = now;
  particleSystem.step(delta, currentHands);
  requestAnimationFrame(animate);
}

bootstrap().catch((error) => {
  console.error(error);
});

requestAnimationFrame(animate);

window.addEventListener("beforeunload", () => {
  controller?.stop();
});
