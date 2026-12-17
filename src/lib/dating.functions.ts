import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { avatarSchema, INSTA_PATTERN, MBTI_PATTERN, NICKNAME_MAX } from "./dating";
import {
  enterQueue,
  exitQueue,
  loadRoom,
  loadSnapshots,
  postMessage,
  recordChoice,
  saveReveal,
  saveSnapshot,
  upsertProfile,
} from "./dating.server";

const token = z.uuid();
const inRoom = z.object({ token, roomId: z.uuid() });

export const saveProfile = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        token,
        nickname: z.string().trim().min(1).max(NICKNAME_MAX),
        mbti: z.string().regex(MBTI_PATTERN),
        avatar: avatarSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }) => upsertProfile(data));

export const joinQueue = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token }).parse(d))
  .handler(async ({ data }) => enterQueue(data.token));

export const leaveQueue = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token }).parse(d))
  .handler(async ({ data }) => exitQueue(data.token));

export const getRoom = createServerFn({ method: "POST" })
  .inputValidator((d) => inRoom.parse(d))
  .handler(async ({ data }) => loadRoom(data.token, data.roomId));

export const sendMessage = createServerFn({ method: "POST" })
  .inputValidator((d) => inRoom.extend({ body: z.string().trim().min(1).max(300) }).parse(d))
  .handler(async ({ data }) => postMessage(data.token, data.roomId, data.body));

export const choose = createServerFn({ method: "POST" })
  .inputValidator((d) => inRoom.extend({ choice: z.enum(["o", "x"]) }).parse(d))
  .handler(async ({ data }) => recordChoice(data.token, data.roomId, data.choice));

export const submitReveal = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    inRoom
      .extend({
        selfie: z.string().startsWith("data:image/jpeg;base64,").max(600_000).optional(),
        insta: z.string().regex(INSTA_PATTERN).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) =>
    saveReveal(data.token, data.roomId, { selfie: data.selfie, insta: data.insta }),
  );

export const submitSnapshot = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    inRoom
      .extend({ image: z.string().startsWith("data:image/jpeg;base64,").max(300_000) })
      .parse(d),
  )
  .handler(async ({ data }) => saveSnapshot(data.token, data.roomId, data.image));

export const getSnapshots = createServerFn({ method: "POST" })
  .inputValidator((d) => inRoom.parse(d))
  .handler(async ({ data }) => loadSnapshots(data.token, data.roomId));
