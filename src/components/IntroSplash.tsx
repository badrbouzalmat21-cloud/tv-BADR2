import { useCallback, useEffect, useRef, useState } from "react";
import { UI_COPY, type AppLang } from "../utils/i18n";

interface IntroSplashProps {
  lang?: AppLang;
  onDone: () => void;
}

const INTRO_IMG_SRC = "/assets/intro-tb.webp";
const INTRO_AUDIO_SRC = "/assets/intro.mp3";

// Fast, snappy intro timings so users enter the app immediately
const AUTO_REVEAL_MS = 950;
const REVEAL_TO_FINAL_MS = 480;
const FINAL_TO_EXIT_MS = 1050;
const FINAL_TO_DONE_MS = 1480;
// Slight extra hold when user tapped/pressed a key so intro.mp3 tail finishes smoothly
const SOUND_FINAL_TO_EXIT_MS = 1850;
const SOUND_FINAL_TO_DONE_MS = 2350;

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export function IntroSplash({ lang = "fr", onDone }: IntroSplashProps) {
  const introText = UI_COPY[lang].intro;
  const [phase, setPhase] = useState<"zoom" | "reveal" | "final" | "exit">("zoom");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const bufferPromiseRef = useRef<Promise<ArrayBuffer | null> | null>(null);

  const startedRef = useRef(false);
  const playedRef = useRef(false);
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

  const playIntroAudioSync = useCallback((): void => {
    if (playedRef.current) return;
    const audio = audioRef.current;
    if (!audio) {
      void playViaWebAudio();
      return;
    }
    try {
      audio.muted = false;
      audio.volume = 1;
      if (audio.readyState >= 1) {
        audio.currentTime = 0;
      }
      const p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          playedRef.current = true;
        }).catch(() => {
          void playViaWebAudio();
        });
      } else {
        playedRef.current = true;
      }
    } catch {
      void playViaWebAudio();
    }
  }, [playViaWebAudio]);

  const launchReveal = useCallback(
    (withSound: boolean) => {
      if (startedRef.current || exitedRef.current) return;
      startedRef.current = true;
      clearTimers();

      if (withSound) {
        playIntroAudioSync();
      }

      setPhase("reveal");
      const exitDelay = withSound ? SOUND_FINAL_TO_EXIT_MS : FINAL_TO_EXIT_MS;
      const doneDelay = withSound ? SOUND_FINAL_TO_DONE_MS : FINAL_TO_DONE_MS;

      timersRef.current.push(
        window.setTimeout(() => {
          if (exitedRef.current) return;
          setPhase("final");
        }, REVEAL_TO_FINAL_MS),
        window.setTimeout(() => {
          if (exitedRef.current) return;
          setPhase("exit");
        }, REVEAL_TO_FINAL_MS + exitDelay),
        window.setTimeout(finishNow, REVEAL_TO_FINAL_MS + doneDelay)
      );
    },
    [clearTimers, finishNow, playIntroAudioSync]
  );

  // Auto-advance rapidly on mount (respects prefers-reduced-motion)
  useEffect(() => {
    if (typeof window !== "undefined" && !bufferPromiseRef.current) {
      bufferPromiseRef.current = fetch(INTRO_AUDIO_SRC)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setPhase("final");
      timersRef.current.push(
        window.setTimeout(() => setPhase("exit"), 350),
        window.setTimeout(finishNow, 600)
      );
      return () => clearTimers();
    }

    const autoId = window.setTimeout(() => {
      launchReveal(false);
    }, AUTO_REVEAL_MS);
    timersRef.current.push(autoId);

    return () => clearTimers();
  }, [finishNow, launchReveal]);

  // Any keypress triggers the reveal with sound (Escape skips immediately)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        finishNow();
        return;
      }
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      if (!startedRef.current && !exitedRef.current) {
        launchReveal(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finishNow, launchReveal]);

  // Clean up Web Audio context on unmount
  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const showFinal = phase === "final" || phase === "exit";

  return (
    <div
      role="dialog"
      aria-label={introText.aria}
      onClick={phase === "zoom" ? () => launchReveal(true) : undefined}
      style={{ touchAction: "manipulation" }}
      className={`intro-fast-overlay fixed inset-0 z-[12000] flex items-center justify-center overflow-hidden bg-[#030203] ${
        phase === "zoom" ? "cursor-pointer" : ""
      } ${phase === "reveal" ? "is-reveal" : ""} ${showFinal ? "show-final" : ""} ${
        phase === "exit" ? "is-exit" : ""
      }`}
    >
      {/* Inline audio element with playsInline for iOS Safari / Android Chrome */}
      <audio
        ref={audioRef}
        src={INTRO_AUDIO_SRC}
        preload="auto"
        playsInline
        className="hidden"
      />

      {/* Lightweight 29KB WebP monogram stage — zero WebGL compilation stall */}
      <div className="intro-webp-stage pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden bg-[#030203]">
        <img
          src={INTRO_IMG_SRC}
          alt=""
          width={1280}
          height={714}
          decoding="async"
          fetchPriority="high"
          className="intro-webp-img h-full w-full max-w-[1440px] object-contain sm:object-cover"
        />
      </div>

      {/* Subtle anamorphic crimson flash streak on reveal */}
      <div className="intro-flash-streak pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2" />

      {/* Soft cinematic vignette frame */}
      <div className="intro-vignette pointer-events-none absolute inset-0" />

      {/* Subtle crimson ambient glow behind the final lockup */}
      <div className="intro-final-glow pointer-events-none absolute" />

      {/* Final Lockup: TV [▶] BADR · FILM & STREAMING + Horizon Laser Line */}
      <div className="intro-final-lockup pointer-events-none relative z-[3] flex flex-col items-center select-none">
        <div className="intro-final-wordmark font-display flex items-center font-extrabold leading-none text-white">
          <span>TV</span>
          <span className="intro-final-play" aria-hidden="true" />
          <span>BADR</span>
        </div>
        <div className="intro-final-subtitle">{introText.subtitle}</div>
        <div className="intro-final-line" />
      </div>

      {/* First-frame minimal luxury typography (NO sound icon/mention) */}
      {phase === "zoom" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(1.85rem,env(safe-area-inset-bottom))] z-[4] flex flex-col items-center px-4 text-center select-none">
          <div className="font-display text-[clamp(0.76rem,1.45vw,1.02rem)] font-bold uppercase tracking-[0.26em] text-zinc-100/95">
            TV-BADR <span className="mx-1.5 text-zinc-400">·</span> {introText.subtitle}
          </div>
          <div className="mt-2 h-[1px] w-[min(300px,58vw)] bg-gradient-to-r from-transparent via-[#e50914]/60 to-transparent" />
        </div>
      )}

      {/* Minimal hairline skip button */}
      {phase !== "exit" && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            finishNow();
          }}
          className="absolute right-[max(1.15rem,env(safe-area-inset-right))] top-[max(1.15rem,env(safe-area-inset-top))] z-[5] cursor-pointer rounded-[3px] border border-white/25 bg-[#0e0a0b]/60 px-3.5 py-1 text-[0.7rem] font-medium uppercase tracking-[0.18em] text-zinc-200 transition-colors hover:border-[#e50914]/75 hover:bg-[#e50914]/85 hover:text-white"
        >
          {introText.skip}
        </button>
      )}
    </div>
  );
}
