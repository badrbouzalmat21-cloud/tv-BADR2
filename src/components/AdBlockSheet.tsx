import { ExternalLink, ShieldCheck, X } from "lucide-react";
import { UI_COPY, type AppLang } from "../utils/i18n";

interface AdBlockSheetProps {
  open: boolean;
  lang?: AppLang;
  onClose: () => void;
}

interface ExtensionOption {
  id: "ubol" | "ubo" | "brave" | "adguard";
  name: string;
  browsers: string;
  href: string;
  badgeKey: "pc" | "pcAndroid" | "mobile" | "ios";
}

const FREE_EXTENSIONS: ExtensionOption[] = [
  {
    id: "ubol",
    name: "uBlock Origin Lite",
    browsers: "Chrome · Edge · Opera",
    href: "https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh",
    badgeKey: "pc",
  },
  {
    id: "ubo",
    name: "uBlock Origin",
    browsers: "Firefox · Firefox Android",
    href: "https://addons.mozilla.org/firefox/addon/ublock-origin/",
    badgeKey: "pcAndroid",
  },
  {
    id: "brave",
    name: "Brave Browser",
    browsers: "Windows · Mac · Android · iPhone",
    href: "https://brave.com/",
    badgeKey: "mobile",
  },
  {
    id: "adguard",
    name: "AdGuard",
    browsers: "Safari · iPhone · Android",
    href: "https://adguard.com/",
    badgeKey: "ios",
  },
];

export function AdBlockSheet({ open, lang = "fr", onClose }: AdBlockSheetProps) {
  if (!open) return null;
  const copy = UI_COPY[lang].adBlock;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.aria}
      onClick={onClose}
      className="fixed inset-0 z-[10500] flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] overflow-hidden rounded-xl border border-white/15 bg-[#101016] text-white shadow-2xl shadow-black/80"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] bg-[#14141c] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="m-0 text-[1.02rem] font-extrabold tracking-[-0.02em] text-white">
                {copy.title}
              </h2>
              <p className="m-0 text-[0.74rem] text-emerald-400">
                {copy.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.close}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1c1c25] text-zinc-300 transition-colors hover:border-white/40 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">
          <p className="m-0 mb-4 text-[0.8rem] leading-relaxed text-zinc-300">
            {copy.intro}
          </p>

          <div className="space-y-2.5">
            {FREE_EXTENSIONS.map((ext) => (
              <a
                key={ext.id}
                href={ext.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#15151e] p-3.5 text-left no-underline transition-colors hover:border-emerald-500/50 hover:bg-[#191d22]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[0.9rem] font-bold text-white">
                      {ext.name}
                    </span>
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[0.64rem] font-semibold text-emerald-300">
                      {copy.badges[ext.badgeKey]}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[0.71rem] font-medium text-zinc-400">
                    {ext.browsers}
                  </div>
                  <p className="m-0 mt-1 text-[0.74rem] leading-snug text-zinc-300/90">
                    {copy.descs[ext.id]}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-[0.75rem] font-bold text-white transition-colors group-hover:bg-emerald-500">
                  <span>{copy.install}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </span>
              </a>
            ))}
          </div>

          <p className="m-0 mt-4 border-t border-white/[0.06] pt-3 text-[0.72rem] leading-relaxed text-zinc-400">
            {copy.tip}
          </p>
        </div>
      </div>
    </div>
  );
}
