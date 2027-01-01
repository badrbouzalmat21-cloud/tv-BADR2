import { useCallback, useEffect, useRef, useState } from "react";
import { createIntroScene, type IntroSceneHandle } from "./introScene";

interface IntroSplashProps {
  onDone: () => void;
}

const INTRO_AUDIO_SRC = "/assets/intro.mp3";
// Full intro.mp3 is ~4.10s; exit shortly after the final lockup holds with the sound tail
const FINAL_TO_EXIT_MS = 2700;
const FINAL_TO_DONE_MS = 3400;

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export function IntroSplash({ onDone }: IntroSplashProps) {
  const [phase, setPhase] = useState<"idle" | "reveal" | "final" | "exit">("idle");
  const [webglOk, setWebglOk] = useState(true);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<IntroSceneHandle | null>(null);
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

  const triggerReveal = useCallback(() => {
    if (startedRef.current || exitedRef.current) return;
    startedRef.current = true;

    // Fire Netflix-style intro audio synchronously inside the user gesture (desktop & mobile)
    playIntroAudioSync();
    setPhase("reveal");

    if (sceneRef.current) {
      sceneRef.current.pulseTap();
      sceneRef.current.triggerReveal();
    } else {
      // Fallback if WebGL unavailable: jump right to crisp TV-BADR final frame
      setPhase("final");
      clearTimers();
      timersRef.current.push(
        window.setTimeout(() => setPhase("exit"), FINAL_TO_EXIT_MS),
        window.setTimeout(finishNow, FINAL_TO_DONE_MS)
      );
    }
  }, [clearTimers, finishNow, playIntroAudioSync]);

  // Mount Three.js cinematic 3D stage once
  useEffect(() => {
    // Preload audio bytes for instant Web Audio fallback on iOS/Android
    if (typeof window !== "undefined" && !bufferPromiseRef.current) {
      bufferPromiseRef.current = fetch(INTRO_AUDIO_SRC)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setWebglOk(false);
      setPhase("final");
      timersRef.current.push(
        window.setTimeout(() => setPhase("exit"), 450),
        window.setTimeout(finishNow, 750)
      );
      return () => clearTimers();
    }

    const host = hostRef.current;
    if (!host) return;

    const handle = createIntroScene({
      container: host,
      onShowFinal: () => {
        if (exitedRef.current) return;
        setPhase("final");
        clearTimers();
        timersRef.current.push(
          window.setTimeout(() => setPhase("exit"), FINAL_TO_EXIT_MS),
          window.setTimeout(finishNow, FINAL_TO_DONE_MS)
        );
      },
    });

    if (!handle) {
      setWebglOk(false);
    } else {
      sceneRef.current = handle;
    }

    return () => {
      clearTimers();
      if (sceneRef.current) {
        sceneRef.current.dispose();
        sceneRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Any keypress launches the 3D split + Netflix sound (Escape skips immediately)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        finishNow();
        return;
      }
      // Ignore pure modifier keys alone
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      if (!startedRef.current && !exitedRef.current) {
        triggerReveal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finishNow, triggerReveal]);

  // Dispose Web Audio context cleanly on unmount
  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sceneRef.current) return;
    const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    const ny = -((e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
    sceneRef.current.setPointerNormalized(nx, ny);
  };

  const handlePointerLeave = () => {
    sceneRef.current?.setPointerNormalized(0, 0);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch || !sceneRef.current) return;
    const nx = (touch.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    const ny = -((touch.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
    sceneRef.current.setPointerNormalized(nx, ny);
  };

  const showFinal = phase === "final" || phase === "exit";

  return (
    <div
      role="dialog"
      aria-label="Introduction 3D TV-BADR"
      onClick={phase === "idle" ? triggerReveal : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onTouchMove={handleTouchMove}
      style={{ touchAction: "manipulation" }}
      className={`intro-3d-overlay fixed inset-0 z-[12000] flex items-center justify-center overflow-hidden bg-[#050306] ${
        phase === "idle" ? "cursor-pointer" : ""
      } ${showFinal ? "show-final" : ""} ${phase === "exit" ? "is-exit" : ""}`}
    >
      {/* Inline audio element with playsInline for iOS Safari / Android Chrome */}
      <audio
        ref={audioRef}
        src={INTRO_AUDIO_SRC}
        preload="auto"
        playsInline
        className="hidden"
      />

      {/* Isolated empty WebGL container (no React siblings inside) */}
      <div
        ref={hostRef}
        className={`intro-3d-host pointer-events-none absolute inset-0 ${
          !webglOk ? "hidden" : ""
        }`}
      />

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
        <div className="intro-final-subtitle">FILM &amp; STREAMING</div>
        <div className="intro-final-line" />
      </div>

      {/* First-frame minimal luxury typography matching reference (NO sound icon/mention) */}
      {phase === "idle" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(2rem,env(safe-area-inset-bottom))] z-[4] flex flex-col items-center px-4 text-center select-none">
          <div className="font-display text-[clamp(0.76rem,1.45vw,1.02rem)] font-bold uppercase tracking-[0.26em] text-zinc-100/95">
            TV-BADR <span className="mx-1.5 text-zinc-400">·</span> FILM &amp; STREAMING
          </div>
          <div className="mt-2 h-[1px] w-[min(320px,62vw)] bg-gradient-to-r from-transparent via-[#e50914]/55 to-transparent" />
          <div className="mt-2 text-[clamp(0.62rem,1.05vw,0.74rem)] font-medium uppercase tracking-[0.28em] text-zinc-400/90">
            Appuyer pour entrer
          </div>
        </div>
      )}

      {/* Minimal hairline PASSER button matching reference */}
      {phase !== "exit" && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            finishNow();
          }}
          className="absolute right-[max(1.25rem,env(safe-area-inset-right))] top-[max(1.25rem,env(safe-area-inset-top))] z-[5] cursor-pointer rounded-[3px] border border-white/25 bg-[#0e0a0b]/55 px-3.5 py-1 text-[0.7rem] font-medium uppercase tracking-[0.18em] text-zinc-200 transition-colors hover:border-[#e50914]/70 hover:bg-[#e50914]/85 hover:text-white"
        >
          Passer
        </button>
      )}
    </div>
  );
}
