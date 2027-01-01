import { Film, Info, RefreshCw, Subtitles, X } from "lucide-react";

interface GuideSheetProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_TIPS = [
  {
    icon: Subtitles,
    title: "Sous-titres / Traduction",
    text: "Si la traduction arabe ne s'affiche pas ou est décalée, cliquez sur le menu Sous-titres sous le lecteur et changez de choix (AR 1, AR 2, AR 3…), ou passez à une autre source.",
  },
  {
    icon: RefreshCw,
    title: "Changer de Source (Films & Séries)",
    text: "Si un film ou un épisode ne charge pas ou s'arrête, basculez entre Source 1, Source 2 et Source 3 — ou choisissez un autre serveur dans Source 3.",
  },
  {
    icon: Film,
    title: "Catalogue & Recherche",
    text: "Utilisez les badges de plateformes (Netflix, HBO / Max, Disney+, Prime, Apple TV+, Shahid) ou les genres pour filtrer rapidement vos films et séries.",
  },
];

export function GuideSheet({ open, onClose }: GuideSheetProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guide rapide TV-BADR"
      onClick={onClose}
      className="fixed inset-0 z-[10600] flex items-center justify-center bg-black/78 p-3 backdrop-blur-sm sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-white/[0.14] bg-[linear-gradient(180deg,#16161d_0%,#0d0d12_100%)] text-white shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e50914]/40 bg-[#e50914]/15 text-[#ff4d57]">
              <Info className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display m-0 text-[0.96rem] font-extrabold tracking-[-0.02em] text-white">
                Important à lire
              </h2>
              <p className="m-0 text-[0.7rem] text-zinc-400">
                Guide rapide TV-BADR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/[0.05] text-zinc-300 transition-colors hover:border-white/35 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-2.5 px-4 py-4 sm:px-5">
          {GUIDE_TIPS.map(({ icon: Icon, title, text }) => (
            <div
              key={title}
              className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e50914]/14 text-[#ff4d57]">
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[0.8rem] font-bold text-white">{title}</div>
                <p className="m-0 mt-0.5 text-[0.75rem] leading-relaxed text-zinc-300/95">
                  {text}
                </p>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={onClose}
            className="mt-1 flex h-10 w-full cursor-pointer items-center justify-center rounded-xl border-0 bg-[#e50914] text-[0.82rem] font-bold text-white shadow-[0_6px_18px_rgba(229,9,20,0.35)] transition-colors hover:bg-[#c90812]"
          >
            J&apos;ai compris
          </button>
        </div>
      </div>
    </div>
  );
}
