import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  avatarSchema,
  dateOutcome,
  DEFAULT_AVATAR,
  type AvatarConfig,
  type Choice,
  type Person,
  type RoomView,
} from "./dating";

// After the chat ends, a player who never answers O/X ends the date.
const DECISION_GRACE_MS = 60_000;
const ROOM_COLS = "id,a_id,b_id,status,ends_at,a_choice,b_choice,a_insta,b_insta";

async function playerId(token: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("players")
    .select("id")
    .eq("token", token)
    .maybeSingle();
  if (error) throw new Error("database error");
  return data?.id ?? null;
}

async function memberRoom(token: string, roomId: string) {
  const me = await playerId(token);
  if (!me) return null;
  const { data, error } = await supabaseAdmin
    .from("rooms")
    .select(ROOM_COLS)
    .eq("id", roomId)
    .maybeSingle();
  if (error) throw new Error("database error");
  if (!data || (data.a_id !== me && data.b_id !== me)) return null;
  return { room: data, me, isA: data.a_id === me };
}

function asChoice(value: string | null): Choice | null {
  return value === "o" || value === "x" ? value : null;
}

export async function upsertProfile(input: {
  token: string;
  nickname: string;
  mbti: string;
  avatar: AvatarConfig;
}) {
  const { error } = await supabaseAdmin
    .from("players")
    .upsert({ ...input, updated_at: new Date().toISOString() }, { onConflict: "token" });
  if (error) throw new Error("database error");
  return { ok: true };
}

export async function enterQueue(token: string) {
  const me = await playerId(token);
  if (!me) return { playerId: null, roomId: null };
  const { data, error } = await supabaseAdmin.rpc("join_queue", { p_player: me });
  if (error) throw new Error("database error");
  return { playerId: me, roomId: data ?? null };
}

export async function exitQueue(token: string) {
  const me = await playerId(token);
  if (me) await supabaseAdmin.from("queue").delete().eq("player_id", me);
  return { ok: true };
}

export async function loadRoom(token: string, roomId: string): Promise<RoomView | null> {
  const ctx = await memberRoom(token, roomId);
  if (!ctx) return null;
  const { room, me, isA } = ctx;
  const partnerId = isA ? room.b_id : room.a_id;

  const [players, messages] = await Promise.all([
    supabaseAdmin.from("players").select("id,nickname,mbti,avatar").in("id", [me, partnerId]),
    supabaseAdmin
      .from("messages")
      .select("id,sender_id,body")
      .eq("room_id", room.id)
      .order("id")
      .limit(500),
  ]);
  if (players.error || messages.error) throw new Error("database error");

  const person = (id: string): Person => {
    const row = players.data.find((p) => p.id === id);
    return {
      nickname: row?.nickname ?? "익명",
      mbti: row?.mbti ?? "",
      avatar: avatarSchema.safeParse(row?.avatar).data ?? DEFAULT_AVATAR,
    };
  };

  const now = Date.now();
  const outcome = dateOutcome(asChoice(room.a_choice), asChoice(room.b_choice));
  const timedOut = now > Date.parse(room.ends_at) + DECISION_GRACE_MS;
  let status: RoomView["status"];
  if (outcome !== "pending") status = outcome;
  else if (room.status === "ended" || timedOut) status = "ended";
  else status = "chat";
  if (status === "ended" && room.status === "chat") {
    await supabaseAdmin
      .from("rooms")
      .update({ status: "ended" })
      .eq("id", room.id)
      .eq("status", "chat");
  }

  let reveal: RoomView["reveal"] = null;
  if (status === "matched") {
    const { data, error } = await supabaseAdmin
      .from("rooms")
      .select("a_selfie,b_selfie")
      .eq("id", room.id)
      .single();
    if (error) throw new Error("database error");
    const mine = isA ? data.a_selfie : data.b_selfie;
    const theirs = isA ? data.b_selfie : data.a_selfie;
    reveal = {
      mySelfie: mine,
      // A face is shown only once both have taken their own selfie.
      partnerSelfie: mine ? theirs : null,
      partnerReady: theirs !== null,
      myInsta: isA ? room.a_insta : room.b_insta,
      partnerInsta: isA ? room.b_insta : room.a_insta,
    };
  }

  return {
    status,
    endsAt: room.ends_at,
    now,
    me: person(me),
    partner: person(partnerId),
    myChoice: asChoice(isA ? room.a_choice : room.b_choice),
    messages: messages.data.map((m) => ({ id: m.id, mine: m.sender_id === me, body: m.body })),
    reveal,
  };
}

export async function postMessage(token: string, roomId: string, body: string) {
  const ctx = await memberRoom(token, roomId);
  if (!ctx || ctx.room.status !== "chat" || Date.now() >= Date.parse(ctx.room.ends_at)) {
    return { ok: false };
  }
  const { error } = await supabaseAdmin
    .from("messages")
    .insert({ room_id: roomId, sender_id: ctx.me, body });
  return { ok: !error };
}

export async function recordChoice(token: string, roomId: string, choice: Choice) {
  const me = await playerId(token);
  if (!me) return { ok: false };
  const { error } = await supabaseAdmin.rpc("submit_choice", {
    p_room: roomId,
    p_player: me,
    p_choice: choice,
  });
  return { ok: !error };
}

export async function saveReveal(
  token: string,
  roomId: string,
  input: { selfie?: string | undefined; insta?: string | undefined },
) {
  const ctx = await memberRoom(token, roomId);
  if (!ctx || ctx.room.status !== "matched") return { ok: false };
  const patch: { a_selfie?: string; b_selfie?: string; a_insta?: string; b_insta?: string } = {};
  if (input.selfie) patch[ctx.isA ? "a_selfie" : "b_selfie"] = input.selfie;
  if (input.insta) patch[ctx.isA ? "a_insta" : "b_insta"] = input.insta;
  if (Object.keys(patch).length === 0) return { ok: false };
  const { error } = await supabaseAdmin.from("rooms").update(patch).eq("id", roomId);
  return { ok: !error };
}

// --- photos taken during the date -------------------------------------------------------
// Kept in room_snapshots (local-server/extra-migrations), which Lovable's generated types
// do not know yet, hence the untyped client. Where the table is missing, saving fails
// quietly and nothing is shown.
const MAX_SNAPSHOTS = 2;
const snapshots = () => (supabaseAdmin as unknown as SupabaseClient).from("room_snapshots");

export async function saveSnapshot(token: string, roomId: string, image: string) {
  const ctx = await memberRoom(token, roomId);
  if (!ctx || ctx.room.status !== "chat" || Date.now() >= Date.parse(ctx.room.ends_at)) {
    return { ok: false };
  }
  const { count, error: countError } = await snapshots()
    .select("id", { count: "exact", head: true })
    .eq("room_id", roomId)
    .eq("player_id", ctx.me);
  if (countError || (count ?? 0) >= MAX_SNAPSHOTS) return { ok: false };
  const { error } = await snapshots().insert({ room_id: roomId, player_id: ctx.me, image });
  return { ok: !error };
}

/** Every photo of both players, once both chose O; null before that. */
export async function loadSnapshots(token: string, roomId: string) {
  const ctx = await memberRoom(token, roomId);
  if (!ctx || ctx.room.status !== "matched") return null;
  const { data, error } = await snapshots()
    .select("player_id,image")
    .eq("room_id", roomId)
    .order("id");
  if (error) return { mine: [], partner: [] };
  const rows = (data ?? []) as { player_id: string; image: string }[];
  return {
    mine: rows.filter((r) => r.player_id === ctx.me).map((r) => r.image),
    partner: rows.filter((r) => r.player_id !== ctx.me).map((r) => r.image),
  };
}
