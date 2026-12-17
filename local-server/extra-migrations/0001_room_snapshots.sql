-- Photos taken at a random moment during a date (see src/lib/dating.server.ts,
-- saveSnapshot). Shown to both players only when both chose O.
-- Local server only for now: Lovable's drizzle/migrations does not have this table,
-- and the app simply skips the feature where the table is missing.
CREATE TABLE IF NOT EXISTS public.room_snapshots (
  id bigserial PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  image text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_snapshots_room_idx ON public.room_snapshots (room_id);
ALTER TABLE public.room_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_snapshots FROM anon, authenticated;
