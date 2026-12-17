import { AtSign, Camera, Heart, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { INSTA_PATTERN, type RoomView } from "@/lib/dating";
import { squareJpeg } from "@/lib/square-jpeg";

function SelfieCamera({ busy, onSubmit }: { busy: boolean; onSubmit: (selfie: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [shot, setShot] = useState<string | null>(null);

  const stop = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLive(false);
    setReady(false);
  };
  useEffect(() => stop, []);

  const open = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      setShot(null);
      setLive(true);
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
    } catch {
      toast.error("카메라를 켤 수 없어요. 아래 '사진 앱으로 찍기'를 이용해 주세요.");
    }
  };

  const snap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    setShot(squareJpeg(video, video.videoWidth, video.videoHeight, true));
    stop();
  };

  const fromFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setShot(squareJpeg(image, image.naturalWidth, image.naturalHeight, false));
      URL.revokeObjectURL(url);
      stop();
    };
    image.src = url;
  };

  return (
    <div className="flex flex-col items-center">
      <div className="relative size-64 overflow-hidden rounded-full border-4 border-card bg-stage shadow-pop">
        <video
          ref={videoRef}
          playsInline
          muted
          onPlaying={() => setReady(true)}
          className={live ? "size-full -scale-x-100 object-cover" : "hidden"}
        />
        {shot && <img src={shot} alt="내가 찍은 셀카" className="size-full object-cover" />}
        {!live && !shot && (
          <div className="flex size-full items-center justify-center text-stage-foreground">
            <Camera className="size-14" aria-hidden />
          </div>
        )}
      </div>

      <div className="mt-5 flex w-full flex-col gap-2">
        {!live && !shot && (
          <button
            type="button"
            onClick={open}
            className="rounded-full bg-primary py-3.5 font-display text-lg text-primary-foreground shadow-pop"
          >
            카메라 켜기
          </button>
        )}
        {live && (
          <button
            type="button"
            onClick={snap}
            disabled={!ready}
            className="rounded-full bg-primary py-3.5 font-display text-lg text-primary-foreground shadow-pop disabled:opacity-50"
          >
            찰칵! 셀카 찍기
          </button>
        )}
        {shot && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSubmit(shot)}
              className="rounded-full bg-primary py-3.5 font-display text-lg text-primary-foreground shadow-pop disabled:opacity-50"
            >
              이 사진으로 공개하기
            </button>
            <button
              type="button"
              onClick={open}
              className="inline-flex items-center justify-center gap-2 rounded-full border-2 border-border bg-card py-3 text-sm"
            >
              <RefreshCw className="size-4" aria-hidden /> 다시 찍기
            </button>
          </>
        )}
        {!shot && (
          <label className="cursor-pointer py-2 text-center text-sm text-muted-foreground underline">
            사진 앱으로 찍기
            <input
              type="file"
              accept="image/*"
              capture="user"
              className="sr-only"
              onChange={fromFile}
            />
          </label>
        )}
      </div>
    </div>
  );
}

export function Reveal({
  room,
  busy,
  onSelfie,
  onInsta,
  onHome,
  snapshots,
}: {
  room: RoomView;
  /** Photos taken during the date, shown once both chose O. */
  snapshots: { mine: string[]; partner: string[] } | null;
  busy: boolean;
  onSelfie: (selfie: string) => void;
  onInsta: (insta: string) => void;
  onHome: () => void;
}) {
  const reveal = room.reveal;
  const [insta, setInsta] = useState("");
  if (!reveal) return null;
  const cleaned = insta.trim().replace(/^@/, "");

  return (
    <div className="bg-candy flex h-full flex-col items-center overflow-y-auto px-6 py-8 *:w-full *:max-w-md">
      <div className="text-center">
        <h1 className="inline-flex items-center gap-2 font-display text-3xl text-primary">
          <Heart className="size-7 fill-primary" aria-hidden /> 서로 O를 골랐어요!
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {reveal.mySelfie
            ? "이제 아바타 뒤의 진짜 얼굴을 만나보세요."
            : "지금 셀카를 찍으면 서로의 얼굴이 공개돼요. 둘 다 찍어야 볼 수 있어요."}
        </p>
      </div>

      <div className="mt-6">
        {!reveal.mySelfie ? (
          <SelfieCamera busy={busy} onSubmit={onSelfie} />
        ) : (
          <div className="flex flex-col items-center">
            <div className="relative">
              <div className="size-64 overflow-hidden rounded-full border-4 border-card bg-stage shadow-pop">
                {reveal.partnerSelfie ? (
                  <img
                    src={reveal.partnerSelfie}
                    alt={`${room.partner.nickname}님의 셀카`}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center px-8 text-center text-sm text-stage-foreground">
                    {room.partner.nickname}님이 셀카를 찍는 중이에요…
                  </div>
                )}
              </div>
              <img
                src={reveal.mySelfie}
                alt="내 셀카"
                className="absolute -right-2 -bottom-2 size-24 rounded-full border-4 border-card object-cover shadow-pop"
              />
            </div>
            <p className="mt-4 font-display text-xl text-foreground">
              {room.partner.nickname} <span className="text-primary">{room.partner.mbti}</span>
            </p>
          </div>
        )}
      </div>

      {snapshots && snapshots.mine.length + snapshots.partner.length > 0 && (
        <section className="mt-8 rounded-3xl bg-card p-5 shadow-pop">
          <h2 className="font-display text-lg text-foreground">대화 중 찍힌 사진</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {snapshots.partner.map((src, i) => (
              <figure key={`p${i}`}>
                <img
                  src={src}
                  alt={`${room.partner.nickname}님 사진 ${i + 1}`}
                  className="aspect-square w-full rounded-2xl object-cover"
                />
                <figcaption className="mt-1 text-center text-xs text-muted-foreground">
                  {room.partner.nickname}
                </figcaption>
              </figure>
            ))}
            {snapshots.mine.map((src, i) => (
              <figure key={`m${i}`}>
                <img
                  src={src}
                  alt={`내 사진 ${i + 1}`}
                  className="aspect-square w-full rounded-2xl object-cover"
                />
                <figcaption className="mt-1 text-center text-xs text-muted-foreground">
                  나
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8 rounded-3xl bg-card p-5 shadow-pop">
        <h2 className="font-display text-lg text-foreground">인스타 아이디 교환</h2>
        <p className="mt-3 text-sm text-muted-foreground">{room.partner.nickname}님의 인스타</p>
        {reveal.partnerInsta ? (
          <a
            href={`https://instagram.com/${reveal.partnerInsta}`}
            target="_blank"
            rel="noreferrer"
            className="font-display text-xl text-primary underline"
          >
            @{reveal.partnerInsta}
          </a>
        ) : (
          <p className="text-sm text-foreground">아직 알려주지 않았어요.</p>
        )}

        <p className="mt-4 text-sm text-muted-foreground">내 인스타</p>
        {reveal.myInsta && (
          <p className="font-display text-lg text-foreground">@{reveal.myInsta}</p>
        )}
        <form
          className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!INSTA_PATTERN.test(cleaned)) {
              toast.error("인스타 아이디는 영문, 숫자, 마침표, 밑줄만 쓸 수 있어요.");
              return;
            }
            onInsta(cleaned);
            setInsta("");
          }}
        >
          <div className="flex min-w-0 items-center gap-1 rounded-full border-2 border-input bg-background px-4">
            <AtSign className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              aria-label="내 인스타 아이디"
              value={insta}
              onChange={(e) => setInsta(e.target.value)}
              placeholder="instagram_id"
              autoCapitalize="none"
              className="min-w-0 flex-1 bg-transparent py-2.5 outline-hidden"
            />
          </div>
          <button
            type="submit"
            disabled={busy || cleaned.length === 0}
            className="rounded-full bg-primary px-5 font-display text-primary-foreground disabled:opacity-40"
          >
            {reveal.myInsta ? "수정" : "보내기"}
          </button>
        </form>
      </section>

      <button
        type="button"
        onClick={onHome}
        className="mt-6 py-2 text-sm text-muted-foreground underline"
      >
        처음으로 돌아가기
      </button>
    </div>
  );
}
