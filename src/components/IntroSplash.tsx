import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";

interface IntroSplashProps {
  onDone: () => void;
}

const INTRO_AUDIO_SRC = "/assets/intro.mp3";

export function IntroSplash({ onDone }: IntroSplashProps) {
  const [phase, setPhase] = useState<"enter" | "exit">("enter");
  const [needsTapForSound, setNeedsTapForSound] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  const scheduleExit = useCallback(
    (exitMs: number, doneMs: number) => {
      clearTimers();
      timersRef.current.push(
        window.setTimeout(() => setPhase("exit"), exitMs),
        window.setTimeout(onDone, doneMs)
      );
    },
    [onDone]
  );

  const playIntroAudio = useCallback(
    (fromTap = false) => {
      try {
        let audio = audioRef.current;
        if (!audio) {
          audio = new Audio(INTRO_AUDIO_SRC);
          audio.preload = "auto";
          audio.volume = 1;
          audioRef.current = audio;
        }
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise && typeof promise.then === "function") {
          promise
            .then(() => {
              playedRef.current = true;
              setNeedsTapForSound(false);
              if (fromTap) {
                setPhase("enter");
                scheduleExit(2900, 3400);
              }
            })
            .catch(() => {
              setNeedsTapForSound(true);
            });
        } else {
          playedRef.current = true;
          setNeedsTapForSound(false);
        }
      } catch {
        setNeedsTapForSound(true);
      }
    },
    [scheduleExit]
  );

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReduced) {
      playIntroAudio(false);
    }

    scheduleExit(prefersReduced ? 500 : 2800, prefersReduced ? 750 : 3300);

    return () => {
      clearTimers();
    };
  }, [playIntroAudio, scheduleExit]);

  return (
    <div
      onClick={() => {
        if (!playedRef.current) playIntroAudio(true);
      }}
      aria-hidden="true"
      className={`intro-splash fixed inset-0 z-[12000] flex items-center justify-center overflow-hidden bg-[#050507] ${
        phase === "exit" ? "intro-splash-exit" : ""
      }`}
    >
      {/* Volumetric crimson backdrop aura */}
      <div className="intro-aura pointer-events-none absolute inset-0" />

      {/* Subtle cinematic horizontal light streaks */}
      <div className="intro-streak pointer-events-none absolute left-1/2 top-1/2 h-[2px] w-[min(78vw,640px)] -translate-x-1/2 -translate-y-1/2" />

      {/* 3D Perspective Stage */}
      <div className="intro-stage relative flex flex-col items-center justify-center select-none">
        <div className="intro-logo-3d relative flex flex-col items-center">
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

      {/* Subtle tap-for-sound button shown only when browser blocks cold autoplay */}
      {needsTapForSound && phase === "enter" && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            playIntroAudio(true);
          }}
          className="absolute bottom-8 left-1/2 flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-[0.76rem] font-semibold text-white/90 backdrop-blur-md transition-colors hover:bg-white/20"
        >
          <Volume2 className="h-4 w-4 text-[#e50914]" />
          <span>Activer le son</span>
        </button>
      )}
    </div>
  );
}
