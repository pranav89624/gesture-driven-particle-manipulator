import type { Results } from "@mediapipe/hands";
import { Hands } from "@mediapipe/hands";
import { Camera } from "@mediapipe/camera_utils";

export type HandTrackerCallbacks = {
  onResults: (results: Results) => void;
  onError?: (error: Error) => void;
};

export type HandTrackerController = {
  stop: () => void;
};

export async function startHandTracking(
  videoElement: HTMLVideoElement,
  { onResults, onError }: HandTrackerCallbacks
): Promise<HandTrackerController> {
  const hands = new Hands({
    locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.5,
    selfieMode: false
  });

  hands.onResults(onResults);

  let stream: MediaStream | null = null;

  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 960, height: 720 } });
  } catch (error) {
    const err = error instanceof Error ? error : new Error("Camera initialization failed");
    onError?.(err);
    throw err;
  }

  videoElement.srcObject = stream;

  const camera = new Camera(videoElement, {
    onFrame: async () => {
      await hands.send({ image: videoElement });
    },
    width: 960,
    height: 720
  });

  try {
    await camera.start();
  } catch (error) {
    const err = error instanceof Error ? error : new Error("Camera start failed");
    onError?.(err);
    throw err;
  }

  return {
    stop() {
      // Ensure camera is stopped first to prevent new frames
      camera.stop().catch(() => {});
      hands.close().catch(() => {});
      stream?.getTracks().forEach((track) => track.stop());
      videoElement.srcObject = null;
    }
  };
}
