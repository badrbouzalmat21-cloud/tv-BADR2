import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";

interface IntroSplashProps {
  onDone: () => void;
}

const INTRO_AUDIO_SRC = "/assets/intro.mp3";
const INTRO_EXIT_MS = 3650;
const INTRO_DONE_MS = 4150;

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export function IntroSplash({ onDone }: IntroSplashProps) {
  const [phase, setPhase] = useState<"enter" | "exit">("enter");
  const [needsTap, setNeedsTap] = useState(false);
  const [animKey, setAnimKey] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const bufferPromiseRef = useRef<Promise<ArrayBuffer | null> | null>(null);
  const playedRef = useRef(false);
  const gestureHandledRef = useRef(false);
  const exitedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const finishNow = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    clearTimers();
    onDone();
  }, [clearTimers, onDone]);

  const scheduleExit = useCallback(
    (exitMs: number, doneMs: number) => {
      clearTimers();
      timersRef.current.push(
        window.setTimeout(() => setPhase("exit"), exitMs),
        window.setTimeout(finishNow, doneMs)
      );
    },
    [clearTimers, finishNow]
  );

  const playViaWebAudio = useCallback(async () => {
    try {
      const AudioCtx =
        window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!AudioCtx) return false;
      let ctx = audioCtxRef.current;
      if (!ctx) {
        ctx = new AudioCtx();
        audioCtxRef.current = ctx;
      }
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      const rawPromise =
        bufferPromiseRef.current ??
        fetch(INTRO_AUDIO_SRC)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null);
      bufferPromiseRef.current = rawPromise;
      const raw = await rawPromise;
      if (!raw || raw.byteLength === 0) return false;
      // Slice before decodeAudioData so the ArrayBuffer stays reusable
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.connect(ctx.destination);
      src.start(0);
      playedRef.current = true;
      return true;
    } catch {
      return false;
    }
  }, []);

  const playIntroAudioSync = useCallback(
    (fromGesture: boolean): Promise<boolean> => {
      if (playedRef.current) return Promise.resolve(true);

      const audio = audioRef.current;
      if (!audio) {
        return fromGesture ? playViaWebAudio() : Promise.resolve(false);
      }

      try {
        audio.muted = false;
        audio.volume = 1;
        if (audio.readyState >= 1) {
          audio.currentTime = 0;
        }
        const promise = audio.play();
        if (promise && typeof promise.then === "function") {
          return promise
            .then(() => {
              playedRef.current = true;
              return true;
            })
            .catch(() => {
              if (fromGesture) {
                return playViaWebAudio();
              }
              return false;
            });
        }
        playedRef.current = true;
        return Promise.resolve(true);
      } catch {
        return fromGesture ? playViaWebAudio() : Promise.resolve(false);
      }
    },
    [playViaWebAudio]
  );

  const handleUserActivate = useCallback(() => {
    if (gestureHandledRef.current || exitedRef.current) return;
    gestureHandledRef.current = true;

    // Call audio.play() synchronously inside the tap gesture so iOS Safari / Android Chrome allow audio
    void playIntroAudioSync(true);

    setNeedsTap(false);
    setPhase("enter");
    setAnimKey((k) => k + 1);
    scheduleExit(INTRO_EXIT_MS, INTRO_DONE_MS);
  }, [playIntroAudioSync, scheduleExit]);

  useEffect(() => {
    // Preload raw bytes in background for instant Web Audio fallback on mobile
    if (typeof window !== "undefined" && !bufferPromiseRef.current) {
      bufferPromiseRef.current = fetch(INTRO_AUDIO_SRC)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      scheduleExit(500, 750);
      return () => {
        clearTimers();
      };
    }

    let cancelled = false;
    let promptTimer: number | null = null;

    // Attempt cold unmuted autoplay (succeeds on desktop Chrome/Edge with MEI)
    void playIntroAudioSync(false).then((started) => {
      if (cancelled || gestureHandledRef.current || exitedRef.current) return;
      if (promptTimer !== null) {
        window.clearTimeout(promptTimer);
        promptTimer = null;
      }
      if (started) {
        setNeedsTap(false);
        scheduleExit(INTRO_EXIT_MS, INTRO_DONE_MS);
      } else {
        // Mobile browsers block unmuted autoplay: keep splash briefly ready for a single tap to play sound
        setNeedsTap(true);
      }
    });

    // If audio.play() stays pending on slow/strict mobile WebKit, surface the tap trigger
    promptTimer = window.setTimeout(() => {
      if (!cancelled && !playedRef.current && !gestureHandledRef.current && !exitedRef.current) {
        setNeedsTap(true);
      }
    }, 380);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
        if (e.key === "Escape") {
          finishNow();
        } else if (!playedRef.current && !gestureHandledRef.current) {
          handleUserActivate();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      cancelled = true;
      if (promptTimer !== null) window.clearTimeout(promptTimer);
      clearTimers();
      window.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  return (
    <div
      role={needsTap ? "dialog" : undefined}
      aria-label={needsTap ? "Introduction TV-BADR" : undefined}
      aria-hidden={needsTap ? undefined : "true"}
      onClick={needsTap ? handleUserActivate : undefined}
      onTouchEnd={needsTap ? handleUserActivate : undefined}
      style={needsTap ? { touchAction: "manipulation" } : undefined}
      className={`intro-splash fixed inset-0 z-[12000] flex items-center justify-center overflow-hidden bg-[#050507] ${
        needsTap ? "cursor-pointer" : ""
      } ${phase === "exit" ? "intro-splash-exit" : ""}`}
    >
      {/* Inline DOM audio element with playsInline for iOS Safari / Android Chrome */}
      <audio
        ref={audioRef}
        src={INTRO_AUDIO_SRC}
        preload="auto"
        playsInline
        className="hidden"
      />

      {/* Volumetric crimson backdrop aura */}
      <div
        key={`aura-${animKey}`}
        className="intro-aura pointer-events-none absolute inset-0"
      />

      {/* Subtle cinematic horizontal light streaks */}
      <div
        key={`streak-${animKey}`}
        className="intro-streak pointer-events-none absolute left-1/2 top-1/2 h-[2px] w-[min(78vw,640px)] -translate-x-1/2 -translate-y-1/2"
      />

      {/* 3D Perspective Stage */}
      <div className="intro-stage relative flex flex-col items-center justify-center select-none">
        <div
          key={`logo-${animKey}`}
          className="intro-logo-3d relative flex flex-col items-center"
        >
          {/* Extruded crimson play-prism wordmark */}
          <div className="intro-wordmark font-display relative flex items-center text-[clamp(2.8rem,10vw,5.4rem)] font-extrabold leading-none tracking-[-0.04em] text-white">
            <span className="intro-letter-left inline-block">TV</span>
            <svg
              viewBox="0 0 22 18"
              className="intro-prism mx-[0.06em] h-[0.68em] w-[0.82em] shrink-0"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="introRedGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ff2e39" />
                  <stop offset="55%" stopColor="#e50914" />
                  <stop offset="100%" stopColor="#99060d" />
                </linearGradient>
              </defs>
              <polygon points="3,3.5 21,3.5 1,16.5" fill="url(#introRedGrad)" />
            </svg>
            <span className="intro-letter-right inline-block">BADR</span>

            {/* Specular light sweep overlay */}
            <span className="intro-sheen pointer-events-none absolute inset-0" />
          </div>

          {/* Subtitle */}
          <div className="intro-sub mt-3 text-[clamp(0.58rem,1.4vw,0.78rem)] font-semibold uppercase tracking-[0.42em] text-zinc-300/90">
            FILM &amp; STREAMING
          </div>

          {/* Glowing underline beam */}
          <div className="intro-bar mt-4 h-[2px] w-full max-w-[260px] rounded-full" />
        </div>
      </div>

      {/* Shown only when browser blocks unmuted autoplay (mobile iOS/Android) */}
      {needsTap && phase === "enter" && (
        <div className="absolute inset-x-0 bottom-[max(2.25rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-3 px-4">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleUserActivate();
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              handleUserActivate();
            }}
            className="inline-flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-full border border-[#ff4d57]/60 bg-gradient-to-b from-[#f01925] to-[#b5060f] px-6 py-2.5 text-[0.88rem] font-bold tracking-[-0.01em] text-white shadow-[0_8px_28px_rgba(229,9,20,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] transition-transform active:scale-[0.96]"
          >
            <Volume2 className="h-4 w-4 shrink-0" />
            <span>Appuyer pour le son</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              finishNow();
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              finishNow();
            }}
            className="cursor-pointer border-0 bg-transparent px-3 py-1 text-[0.76rem] font-medium text-zinc-400 transition-colors hover:text-white"
          >
            Passer sans son
          </button>
        </div>
      )}
    </div>
  );
}
