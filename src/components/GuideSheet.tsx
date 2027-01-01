import { Film, Info, RefreshCw, Subtitles, X } from "lucide-react";
import { UI_COPY, type AppLang } from "../utils/i18n";

interface GuideSheetProps {
  open: boolean;
  lang?: AppLang;
  onClose: () => void;
}

const TIP_ICONS = [Subtitles, RefreshCw, Film];

export function GuideSheet({ open, lang = "fr", onClose }: GuideSheetProps) {
  if (!open) return null;
  const g = UI_COPY[lang].guide;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={g.aria}
      onClick={onClose}
      className="fixed inset-0 z-[10600] flex items-center justify-center bg-black/82 p-3 sm:p-5"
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
                {g.title}
              </h2>
              <p className="m-0 text-[0.7rem] text-zinc-400">{g.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={g.close}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/[0.05] text-zinc-300 transition-colors hover:border-white/35 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-2.5 px-4 py-4 sm:px-5">
          {g.tips.map((tip, idx) => {
            const Icon = TIP_ICONS[idx] ?? Info;
            return (
              <div
                key={tip.title}
                className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e50914]/14 text-[#ff4d57]">
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[0.8rem] font-bold text-white">{tip.title}</div>
                  <p className="m-0 mt-0.5 text-[0.75rem] leading-relaxed text-zinc-300/95">
                    {tip.text}
                  </p>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onClose}
            className="mt-1 flex h-10 w-full cursor-pointer items-center justify-center rounded-xl border-0 bg-[#e50914] text-[0.82rem] font-bold text-white shadow-[0_6px_18px_rgba(229,9,20,0.35)] transition-colors hover:bg-[#c90812]"
          >
            {g.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
