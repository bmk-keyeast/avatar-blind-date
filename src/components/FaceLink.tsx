import { Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import { decodeExpr, encodeExpr, lerpExpr, type Expr, type ExprStore } from "@/lib/expression";
import { startFaceTracker, type TrackerStatus } from "@/lib/face-tracker";
import { cleanActions, type ActionStore, type Live2DAction } from "@/lib/live2d-actions";
import { squareJpeg } from "@/lib/square-jpeg";

const SEND_EVERY_MS = 100;
// Actions go out when they change and again now and then, for a partner who joined late.
const ACTIONS_RESEND_MS = 3000;
const NO_ACTIONS: readonly Live2DAction[] = [];

/**
 * Reads the front camera (see face-tracker), drives `mine`, and swaps expressions
 * with the partner over a realtime broadcast, along with the expressions and poses
 * each player switched on. The camera picture itself is never shown or sent.
 */
export function FaceLink({
  roomId,
  mine,
  partner,
  myActions,
  partnerActions,
  partnerActionList = NO_ACTIONS,
  snapshot,
}: {
  roomId: string;
  mine: ExprStore;
  partner: ExprStore;
  myActions?: ActionStore;
  partnerActions?: ActionStore;
  /** What the partner's character can do; anything else received is ignored. */
  partnerActionList?: readonly Live2DAction[];
  /**
   * One photo from the camera at a random moment between `from` and `to` (this
   * device's clock, ms), taken while a face is in view; handed to `onCapture`.
   */
  snapshot?: { from: number; to: number; onCapture: (image: string) => void };
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastFaceRef = useRef(0);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const hasSnapshot = snapshot !== undefined;

  useEffect(() => {
    const plan = snapshotRef.current;
    if (!plan) return;
    const key = `snapshot-taken:${roomId}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      // no storage: a reload may take one more (the server keeps at most two)
    }
    const at = plan.from + Math.random() * Math.max(0, plan.to - plan.from);
    let poll = 0;
    const timer = window.setTimeout(
      () => {
        poll = window.setInterval(() => {
          const video = videoRef.current;
          if (Date.now() > plan.to) {
            window.clearInterval(poll);
            return;
          }
          // Only while the tracker sees a face right now.
          if (!video || video.videoWidth === 0 || performance.now() - lastFaceRef.current > 400)
            return;
          const image = squareJpeg(video, video.videoWidth, video.videoHeight, true);
          window.clearInterval(poll);
          if (!image) return;
          try {
            sessionStorage.setItem(key, "1");
          } catch {
            // see above
          }
          snapshotRef.current?.onCapture(image);
        }, 300);
      },
      Math.max(0, at - Date.now()),
    );
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [roomId, hasSnapshot]);

  const [status, setStatus] = useState<TrackerStatus>("starting");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let joined = false;
    let lastSent = 0;
    let partnerTarget: Expr | null = null;
    let partnerShown: Expr | null = null;

    const channel = supabase
      .channel(`face:${roomId}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "expr" }, (message) => {
        const payload: unknown = message["payload"];
        const values =
          payload && typeof payload === "object" ? (payload as Record<string, unknown>)["v"] : null;
        const expr = decodeExpr(values);
        if (expr) partnerTarget = expr;
      })
      .on("broadcast", { event: "actions" }, (message) => {
        const payload: unknown = message["payload"];
        const ids =
          payload && typeof payload === "object" ? (payload as Record<string, unknown>)["a"] : null;
        partnerActions?.set(cleanActions(partnerActionList, ids));
      })
      .subscribe((state) => {
        joined = state === "SUBSCRIBED";
        if (joined) sendActions();
      });

    function sendActions() {
      if (!joined || !myActions) return;
      void channel.send({ type: "broadcast", event: "actions", payload: { a: myActions.get() } });
    }
    const unsubscribeActions = myActions?.subscribe(sendActions);
    const resend = window.setInterval(sendActions, ACTIONS_RESEND_MS);

    const stop = startFaceTracker({
      onStatus: setStatus,
      onVideo: (video) => {
        videoRef.current = video;
      },
      onFrame: () => {
        if (!partnerTarget) return;
        partnerShown = partnerShown ? lerpExpr(partnerShown, partnerTarget, 0.35) : partnerTarget;
        partner.set(partnerShown);
      },
      onExpr: (expr, now) => {
        lastFaceRef.current = now;
        mine.set(expr);
        if (joined && now - lastSent >= SEND_EVERY_MS) {
          lastSent = now;
          void channel.send({ type: "broadcast", event: "expr", payload: { v: encodeExpr(expr) } });
        }
      },
    });

    return () => {
      stop();
      unsubscribeActions?.();
      window.clearInterval(resend);
      void supabase.removeChannel(channel);
      mine.set(null);
      partner.set(null);
      partnerActions?.set([]);
    };
  }, [roomId, mine, partner, myActions, partnerActions, partnerActionList, attempt]);

  if (status === "blocked") {
    return (
      <button
        type="button"
        onClick={() => setAttempt((n) => n + 1)}
        className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs text-primary-foreground"
      >
        <VideoOff className="size-3.5" aria-hidden /> 카메라 켜기
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-background/85 px-2.5 py-1 text-xs text-foreground">
      <Video className="size-3.5" aria-hidden />
      {status === "on" ? "표정 인식 중" : "카메라 준비 중…"}
    </span>
  );
}
