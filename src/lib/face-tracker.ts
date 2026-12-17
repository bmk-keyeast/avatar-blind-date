import type { FaceLandmarker } from "@mediapipe/tasks-vision";

import { exprFromFace, lerpExpr, type Expr } from "./expression";

// A build may serve MediaPipe itself (local-server/ does, for networks without
// internet): VITE_MEDIAPIPE_BASE then holds wasm/ and face_landmarker.task.
const LOCAL_BASE = import.meta.env["VITE_MEDIAPIPE_BASE"] as string | undefined;
// Must match the installed @mediapipe/tasks-vision version.
const WASM_URL = LOCAL_BASE
  ? `${LOCAL_BASE}/wasm`
  : "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL_URL = LOCAL_BASE
  ? `${LOCAL_BASE}/face_landmarker.task`
  : "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
// Face detection is heavy; this leaves the page free for chat and typing.
const DETECT_EVERY_MS = 45;

export type TrackerStatus = "starting" | "on" | "blocked";

/**
 * Browser only. Opens the front camera, runs MediaPipe Face Landmarker and calls
 * `onExpr` with a smoothed expression whenever a face is found. `onFrame` runs on
 * every animation frame, tracked or not. Returns a stop function.
 * The camera picture never leaves this function.
 */
export function startFaceTracker({
  onExpr,
  onStatus,
  onFrame,
  onVideo,
}: {
  onExpr: (expr: Expr, now: number) => void;
  onStatus: (status: TrackerStatus) => void;
  onFrame?: (now: number) => void;
  /** The camera's video element once it plays (null again when stopped). */
  onVideo?: (video: HTMLVideoElement | null) => void;
}): () => void {
  let cancelled = false;
  let raf = 0;
  let stream: MediaStream | null = null;
  let landmarker: FaceLandmarker | null = null;
  let video: HTMLVideoElement | null = null;
  let lastVideoTime = -1;
  let lastDetect = 0;
  let smooth: Expr | null = null;

  const tick = () => {
    const now = performance.now();
    onFrame?.(now);
    if (
      landmarker &&
      video &&
      video.readyState >= 2 &&
      video.currentTime !== lastVideoTime &&
      now - lastDetect >= DETECT_EVERY_MS
    ) {
      lastVideoTime = video.currentTime;
      lastDetect = now;
      const result = landmarker.detectForVideo(video, now);
      const shapes = result.faceBlendshapes[0]?.categories;
      if (shapes) {
        const raw = exprFromFace(shapes, result.facialTransformationMatrixes[0]?.data);
        smooth = smooth ? lerpExpr(smooth, raw, 0.6) : raw;
        onExpr(smooth, now);
      }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  const start = async () => {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (cancelled) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = media;
      const element = document.createElement("video");
      element.muted = true;
      element.playsInline = true;
      element.srcObject = media;
      await element.play();

      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      const create = (delegate: "GPU" | "CPU") =>
        vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });
      const created = await create("GPU").catch(() => create("CPU"));
      if (cancelled) {
        created.close();
        return;
      }
      video = element;
      landmarker = created;
      onVideo?.(element);
      onStatus("on");
    } catch (error) {
      console.warn("Face tracking unavailable", error);
      if (!cancelled) onStatus("blocked");
    }
  };
  onStatus("starting");
  void start();

  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((track) => track.stop());
    landmarker?.close();
    landmarker = null;
    onVideo?.(null);
  };
}
