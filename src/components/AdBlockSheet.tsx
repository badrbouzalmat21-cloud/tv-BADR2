import { ExternalLink, ShieldCheck, X } from "lucide-react";

interface AdBlockSheetProps {
  open: boolean;
  onClose: () => void;
}

interface ExtensionOption {
  name: string;
  browsers: string;
  desc: string;
  href: string;
  badge: string;
}

const FREE_EXTENSIONS: ExtensionOption[] = [
  {
    name: "uBlock Origin Lite",
    browsers: "Chrome · Edge · Opera",
    desc: "Extension gratuite, open-source et ultra-légère recommandée pour bloquer les pubs et pop-ups dans les lecteurs vidéo.",
    href: "https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh",
    badge: "Recommandé PC",
  },
  {
    name: "uBlock Origin",
    browsers: "Firefox · Firefox Android",
    desc: "Version complète sur PC et mobile Android. Bloquer presque toutes les publicités et redirections automatiquement.",
    href: "https://addons.mozilla.org/firefox/addon/ublock-origin/",
    badge: "PC & Android",
  },
  {
    name: "Brave Browser",
    browsers: "Windows · Mac · Android · iPhone",
    desc: "Navigateur gratuit avec bloqueur de pub intégré directement (rien à configurer ni à installer en plus).",
    href: "https://brave.com/",
    badge: "Recommandé Mobile",
  },
  {
    name: "AdGuard",
    browsers: "Safari · iPhone · Android",
    desc: "Protection légère et gratuite pour bloquer les bannières et fenêtres pop-up sur Safari et appareils mobiles.",
    href: "https://adguard.com/",
    badge: "iOS & Safari",
  },
];

export function AdBlockSheet({ open, onClose }: AdBlockSheetProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Installer un bloqueur de pub gratuit"
      onClick={onClose}
      className="fixed inset-0 z-[10500] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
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
                Bloqueur de pub gratuit (1 clic)
              </h2>
              <p className="m-0 text-[0.74rem] text-emerald-400">
                Anti-pub ON · Strict déjà actif sur TV-BADR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1c1c25] text-zinc-300 transition-colors hover:border-white/40 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">
          <p className="m-0 mb-4 text-[0.8rem] leading-relaxed text-zinc-300">
            Pour des raisons de sécurité, les navigateurs interdisent à un site
            d&apos;installer une extension automatiquement sans votre accord. Choisissez
            ci-dessous un bloqueur officiel, gratuit et léger pour supprimer aussi les
            pubs internes des lecteurs tiers :
          </p>

          <div className="space-y-2.5">
            {FREE_EXTENSIONS.map((ext) => (
              <a
                key={ext.name}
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
                      {ext.badge}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[0.71rem] font-medium text-zinc-400">
                    {ext.browsers}
                  </div>
                  <p className="m-0 mt-1 text-[0.74rem] leading-snug text-zinc-300/90">
                    {ext.desc}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-[0.75rem] font-bold text-white transition-colors group-hover:bg-emerald-500">
                  <span>Installer</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </span>
              </a>
            ))}
          </div>

          <p className="m-0 mt-4 border-t border-white/[0.06] pt-3 text-[0.72rem] leading-relaxed text-zinc-400">
            Astuce : après l&apos;installation, actualisez la page TV-BADR. Toutes les
            extensions ci-dessus sont officielles, gratuites et proviennent directement
            des stores vérifiés.
          </p>
        </div>
      </div>
    </div>
  );
}
