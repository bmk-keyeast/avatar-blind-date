import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Circle, LogOut, Send, Timer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ActionPicker } from "@/components/ActionPicker";
import { AvatarViewToggle } from "@/components/AvatarViewToggle";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { FaceLink } from "@/components/FaceLink";
import { Reveal } from "@/components/Reveal";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { Choice } from "@/lib/dating";
import {
  choose,
  getRoom,
  getSnapshots,
  sendMessage,
  submitReveal,
  submitSnapshot,
} from "@/lib/dating.functions";
import { useAvatarView } from "@/lib/avatar-view";
import { createExprStore } from "@/lib/expression";
import { createActionStore } from "@/lib/live2d-actions";
import { live2dModel } from "@/lib/live2d-models";
import { useToken } from "@/lib/session";
import { usePing } from "@/lib/use-ping";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/room/$roomId")({
  head: () => ({
    meta: [
      { title: "1:1 소개팅 중 — 두근아바타" },
      { name: "description", content: "아바타로 나누는 3분 1:1 소개팅 대화방." },
      { property: "og:title", content: "1:1 소개팅 중 — 두근아바타" },
      { property: "og:description", content: "아바타로 나누는 3분 1:1 소개팅 대화방." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RoomPage,
});

function Centered({ title, text, onHome }: { title: string; text: string; onHome?: () => void }) {
  return (
    <div className="bg-candy flex h-full flex-col items-center justify-center px-8 text-center">
      <h1 className="font-display text-2xl text-foreground">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      {onHome && (
        <button
          type="button"
          onClick={onHome}
          className="mt-8 rounded-full bg-primary px-8 py-3 font-display text-lg text-primary-foreground shadow-pop"
        >
          처음으로
        </button>
      )}
    </div>
  );
}

function RoomPage() {
  const { roomId } = Route.useParams();
  const navigate = useNavigate();
  const token = useToken();
  const queryClient = useQueryClient();
  const key = ["room", roomId, token];
  const input = { token: token ?? "", roomId };

  const fetchRoom = useServerFn(getRoom);
  const room = useQuery({
    queryKey: key,
    enabled: token !== null,
    queryFn: async () => {
      const view = await fetchRoom({ data: input });
      return view ? { ...view, offset: view.now - Date.now() } : null;
    },
    // Safety net for pings missed while the connection was down.
    refetchInterval: (query) => (query.state.data?.status === "ended" ? false : 8000),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  usePing(token ? `room:${roomId}` : null, () => void refresh());

  const [myFace] = useState(createExprStore);
  const [partnerFace] = useState(createExprStore);
  const [myActions] = useState(createActionStore);
  const [partnerActions] = useState(createActionStore);
  const view = useAvatarView();

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const send = useServerFn(sendMessage);
  const pick = useServerFn(choose);
  const reveal = useServerFn(submitReveal);
  const sendSnapshot = useServerFn(submitSnapshot);
  const fetchSnapshots = useServerFn(getSnapshots);
  const matched = room.data?.status === "matched";
  const snapshots = useQuery({
    queryKey: ["snapshots", roomId, token],
    enabled: token !== null && matched,
    queryFn: () => fetchSnapshots({ data: input }),
    staleTime: Infinity,
  });
  const [draft, setDraft] = useState("");
  const sendMutation = useMutation({
    mutationFn: (body: string) => send({ data: { ...input, body } }),
    onSuccess: (result) => {
      if (!result.ok) toast.error("메시지를 보내지 못했어요.");
      void refresh();
    },
    onError: () => toast.error("메시지를 보내지 못했어요."),
  });
  const chooseMutation = useMutation({
    mutationFn: (choice: Choice) => pick({ data: { ...input, choice } }),
    onSettled: () => refresh(),
  });
  const revealMutation = useMutation({
    mutationFn: (payload: { selfie: string } | { insta: string }) =>
      reveal({ data: { ...input, ...payload } }),
    onSuccess: (result) => {
      if (!result.ok) toast.error("저장하지 못했어요. 다시 시도해 주세요.");
      void refresh();
    },
    onError: () => toast.error("저장하지 못했어요. 다시 시도해 주세요."),
  });

  const listRef = useRef<HTMLDivElement>(null);
  const messageCount = room.data?.messages.length ?? 0;
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messageCount]);

  const goHome = () => void navigate({ to: "/" });

  if (room.isError) {
    return <Centered title="문제가 생겼어요" text="대화방을 불러오지 못했어요." onHome={goHome} />;
  }
  if (token === null || room.data === undefined) {
    return <Centered title="대화방에 들어가는 중…" text="잠시만 기다려 주세요." />;
  }
  const data = room.data;
  if (data === null) {
    return (
      <Centered
        title="대화방을 찾을 수 없어요"
        text="이미 끝났거나 내 방이 아니에요."
        onHome={goHome}
      />
    );
  }
  if (data.status === "matched") {
    return (
      <Reveal
        room={data}
        busy={revealMutation.isPending}
        onSelfie={(selfie) => revealMutation.mutate({ selfie })}
        onInsta={(insta) => revealMutation.mutate({ insta })}
        onHome={goHome}
        snapshots={snapshots.data ?? null}
      />
    );
  }
  if (data.status === "ended") {
    return (
      <Centered
        title="소개팅이 종료되었어요"
        text="이번 인연은 여기까지예요. 새로운 상대를 만나러 가 볼까요?"
        onHome={goHome}
      />
    );
  }

  // One photo at a random moment between 25 s in and 20 s before the end (this device's clock).
  const endsLocal = Date.parse(data.endsAt) - data.offset;
  const snapshotPlan = {
    from: endsLocal - 180_000 + 25_000,
    to: endsLocal - 20_000,
    onCapture: (image: string) => {
      void sendSnapshot({ data: { ...input, image } }).then(
        (result) => {
          if (result.ok) {
            toast("📸 찰칵! 대화 중 사진이 찍혔어요", {
              description: "둘 다 O를 고르면 서로에게 공개돼요.",
            });
          }
        },
        () => {},
      );
    },
  };
  const myModel = live2dModel(data.me.avatar.character);
  const partnerModel = live2dModel(data.partner.avatar.character);
  const remainingMs = Date.parse(data.endsAt) - (nowMs + data.offset);
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  // A short margin so the server agrees the 3 minutes are over when O is sent.
  const timeUp = remainingMs <= -800;
  const chatOpen = remainingMs > 0;

  const submit = () => {
    const body = draft.trim();
    if (!body || !chatOpen) return;
    setDraft("");
    sendMutation.mutate(body);
  };

  return (
    <div className="grid h-full grid-cols-1 grid-rows-[46%_minmax(0,1fr)] bg-stage md:grid-cols-[minmax(0,1fr)_400px] md:grid-rows-1">
      <section className="bg-stage-gradient flex min-h-0 flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 pt-3 md:px-4 md:pt-4">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-display text-base",
              seconds <= 30
                ? "bg-primary text-primary-foreground"
                : "bg-background/90 text-foreground",
            )}
          >
            <Timer className="size-4" aria-hidden />
            <span aria-label="남은 시간">{clock}</span>
          </span>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                aria-label="소개팅 나가기"
                className="flex size-9 items-center justify-center rounded-full bg-background/90 text-foreground"
              >
                <LogOut className="size-4" aria-hidden />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-[340px] rounded-3xl">
              <AlertDialogHeader>
                <AlertDialogTitle>소개팅을 끝낼까요?</AlertDialogTitle>
                <AlertDialogDescription>
                  나가면 X를 고른 것으로 처리되어 두 사람 모두 소개팅이 종료돼요.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>계속하기</AlertDialogCancel>
                <AlertDialogAction onClick={() => chooseMutation.mutate("x")}>
                  나가기
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {(myModel || partnerModel) && <AvatarViewToggle className="ml-auto" />}
        </div>

        {/* Both characters at the same size, partner on the left. */}
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 p-2 md:gap-4 md:p-4">
          <figure className="relative min-h-0 overflow-hidden rounded-2xl bg-background/10">
            <CharacterAvatar
              store={partnerFace}
              actions={partnerActions}
              config={data.partner.avatar}
              view={view}
              className="h-full w-full"
            />
            <figcaption className="absolute bottom-2 left-2 rounded-full bg-stage/70 px-3 py-1 text-stage-foreground">
              <span className="font-display text-base md:text-xl">{data.partner.nickname}</span>
              <span className="ml-1.5 text-xs opacity-80">{data.partner.mbti}</span>
            </figcaption>
          </figure>
          <figure className="bg-candy relative min-h-0 overflow-hidden rounded-2xl">
            <CharacterAvatar
              store={myFace}
              actions={myActions}
              config={data.me.avatar}
              view={view}
              className="h-full w-full"
            />
            <div className="absolute top-2 left-2">
              <FaceLink
                roomId={roomId}
                mine={myFace}
                partner={partnerFace}
                myActions={myActions}
                partnerActions={partnerActions}
                snapshot={snapshotPlan}
                {...(partnerModel ? { partnerActionList: partnerModel.actions } : {})}
              />
            </div>
            {myModel && myModel.actions.length > 0 && (
              <ActionPicker
                model={myModel}
                store={myActions}
                className="absolute right-2 bottom-2 z-10"
              />
            )}
            <figcaption className="absolute bottom-2 left-2 rounded-full bg-background/85 px-3 py-1 text-xs text-foreground">
              나
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="relative flex min-h-0 flex-col bg-background">
        {timeUp ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            {data.myChoice === null ? (
              <>
                <h2 className="font-display text-2xl text-foreground">3분이 끝났어요!</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.partner.nickname}님과 얼굴을 공개할까요?
                </p>
                <div className="mt-6 grid w-full grid-cols-2 gap-4">
                  <button
                    type="button"
                    aria-label="O 선택"
                    disabled={chooseMutation.isPending}
                    onClick={() => chooseMutation.mutate("o")}
                    className="flex aspect-square items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-pop disabled:opacity-50"
                  >
                    <Circle className="size-20" strokeWidth={3} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="X 선택"
                    disabled={chooseMutation.isPending}
                    onClick={() => chooseMutation.mutate("x")}
                    className="flex aspect-square items-center justify-center rounded-3xl bg-secondary text-secondary-foreground disabled:opacity-50"
                  >
                    <X className="size-20" strokeWidth={3} aria-hidden />
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="font-display text-2xl text-foreground">O를 골랐어요</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.partner.nickname}님의 선택을 기다리는 중이에요…
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pt-5 pb-2">
              {data.messages.length === 0 && (
                <p className="pt-6 text-center text-sm text-muted-foreground">
                  먼저 인사를 건네 보세요. 3분 뒤에 O/X를 고르게 돼요.
                  <br />
                  대화 중 랜덤한 순간에 얼굴 사진이 한 번 찍혀요. 둘 다 O를 고를 때만 공개돼요.
                </p>
              )}
              {data.messages.map((message) => (
                <div
                  key={message.id}
                  className={cn("flex", message.mine ? "justify-end" : "justify-start")}
                >
                  <p
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2 text-[15px] break-words whitespace-pre-wrap",
                      message.mine
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md bg-secondary text-secondary-foreground",
                    )}
                  >
                    {message.body}
                  </p>
                </div>
              ))}
            </div>
            <form
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-border px-3 py-3"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <input
                aria-label="메시지"
                value={draft}
                maxLength={300}
                disabled={!chatOpen}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="메시지를 입력하세요"
                className="min-w-0 rounded-full border-2 border-input bg-card px-4 py-2.5 text-base outline-hidden focus:border-primary"
              />
              <button
                type="submit"
                aria-label="보내기"
                disabled={!chatOpen || draft.trim().length === 0}
                className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
              >
                <Send className="size-5" aria-hidden />
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
