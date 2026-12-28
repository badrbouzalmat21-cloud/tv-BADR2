import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MAGNET_LIMIT,
  type CatalogItem,
  type DlDataPack,
} from "../data/catalog";
import {
  copyToClipboard,
  getHostLabel,
  loadDlData,
  loadMagnets,
  pad2,
  tvEpisodeCounts,
  type MagnetLoadResult,
} from "../utils/stream";
import { sanitizeExternalUrl } from "../utils/adShield";

interface DownloadSheetProps {
  item: CatalogItem | null;
  initialSeason: number;
  initialEpisode: number;
  onClose: () => void;
}

interface MagnetCacheEntry {
  loading: boolean;
  result: MagnetLoadResult | null;
  error: string;
}

export function DownloadSheet({
  item,
  initialSeason,
  initialEpisode,
  onClose,
}: DownloadSheetProps) {
  const [tab, setTab] = useState<"direct" | "magnet">("direct");
  const [season, setSeason] = useState(initialSeason || 1);
  const [episode, setEpisode] = useState(initialEpisode || 1);
  const [dlPack, setDlPack] = useState<DlDataPack | null>(null);
  const [dlError, setDlError] = useState("");
  const [dlLoading, setDlLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [magnetNotice, setMagnetNotice] = useState<string>("");
  const magnetCacheRef = useRef<Record<string, MagnetCacheEntry>>({});
  const [, setCacheTick] = useState(0);

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);

  useEffect(() => {
    if (!item) return;
    setTab("direct");
    setSeason(Math.max(1, Math.min(initialSeason || 1, counts.length || 1)));
    setEpisode(initialEpisode || 1);
    setCopiedId(null);
    setMagnetNotice("");
  }, [item, initialSeason, initialEpisode, counts.length]);

  const loadPack = useCallback(() => {
    setDlLoading(true);
    setDlError("");
    return loadDlData()
      .then((data) => {
        setDlPack(data);
        setDlLoading(false);
        return data;
      })
      .catch((err) => {
        setDlError(err instanceof Error ? err.message : "erreur inconnue");
        setDlLoading(false);
        return null;
      });
  }, []);

  // Lazy load /dl-data.json only when the download sheet is opened
  useEffect(() => {
    if (!item || dlPack) return;
    let cancelled = false;
    setDlLoading(true);
    setDlError("");
    loadDlData()
      .then((data) => {
        if (!cancelled) {
          setDlPack(data);
          setDlLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDlError(err instanceof Error ? err.message : "erreur inconnue");
          setDlLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [item, dlPack]);

  // If a TV show has zero direct 1Flow links at all, auto-open Magnet tab so user gets working links immediately
  const autoSwitchedRef = useRef<string>("");
  useEffect(() => {
    if (!item || !dlPack) return;
    const key = `${item.type}:${item.id}:${initialSeason}:${initialEpisode}`;
    if (autoSwitchedRef.current === key) return;
    autoSwitchedRef.current = key;
    if (item.type === "tv") {
      const exactKey = `tv:${item.id}:${initialSeason || 1}:${initialEpisode || 1}`;
      const hasExact = (dlPack.dl[exactKey]?.length ?? 0) > 0;
      const hasPack = (dlPack.dl[`tv:${item.id}:1:1`]?.length ?? 0) > 0;
      if (!hasExact && !hasPack && dlPack.imdb[`tv:${item.id}`]) {
        setTab("magnet");
      }
    }
  }, [item, dlPack, initialSeason, initialEpisode]);

  const maxEp = item?.type === "tv" ? counts[season - 1] || 1 : 1;
  const safeEpisode = Math.min(episode, maxEp);
  const magnetKey = item
    ? `${item.type}:${item.id}${item.type === "tv" ? `:${season}:${safeEpisode}` : ""}`
    : "";

  const fetchMagnetEntry = useCallback(
    (force: boolean) => {
      if (!item || !dlPack || !magnetKey) return;
      const existing = magnetCacheRef.current[magnetKey];
      if (existing && !force) return;

      const imdbKey = `${item.type}:${item.id}`;
      const imdb = dlPack.imdb[imdbKey];
      if (!imdb) return;

      const idPath =
        item.type === "tv" ? `${imdb}:${season}:${safeEpisode}` : imdb;
      const entry: MagnetCacheEntry = { loading: true, result: null, error: "" };
      magnetCacheRef.current[magnetKey] = entry;
      setCacheTick((t) => t + 1);

      loadMagnets(item.type, idPath)
        .then((res) => {
          entry.loading = false;
          entry.result = res;
        })
        .catch((err) => {
          entry.loading = false;
          entry.error = err instanceof Error ? err.message : "erreur";
        })
        .finally(() => {
          setCacheTick((t) => t + 1);
        });
    },
    [item, dlPack, magnetKey, season, safeEpisode]
  );

  useEffect(() => {
    if (item && tab === "magnet" && dlPack) {
      fetchMagnetEntry(false);
    }
  }, [item, tab, dlPack, fetchMagnetEntry]);

  if (!item) return null;

  const isTv = item.type === "tv";
  const exactKey = isTv
    ? `tv:${item.id}:${season}:${safeEpisode}`
    : `movie:${item.id}`;
  const exactRaw = dlPack?.dl[exactKey] ?? [];
  const usedFallbackPack =
    Boolean(isTv && exactRaw.length === 0 && (dlPack?.dl[`tv:${item.id}:1:1`]?.length ?? 0) > 0);
  const effectiveRaw = usedFallbackPack
    ? dlPack?.dl[`tv:${item.id}:1:1`] ?? []
    : exactRaw;

  const directLinks = (() => {
    const seen = new Set<string>();
    const out: { label: string; url: string; host: string }[] = [];
    for (const pair of effectiveRaw) {
      const label = String(pair?.[0] ?? "").trim() || "Source";
      const url = sanitizeExternalUrl(pair?.[1]);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({ label, url, host: getHostLabel(url) });
    }
    return out;
  })();

  const imdbId = dlPack?.imdb[`${item.type}:${item.id}`] ?? "";
  const magnetEntry = magnetCacheRef.current[magnetKey];

  const handleCopy = async (magnet: string, id: string) => {
    const ok = await copyToClipboard(magnet);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    }
  };

  const handleMagnetClick = (magnet: string, id: string) => {
    // Allow native magnet: protocol launch, and copy + notify in case browser/preview has no torrent handler
    void copyToClipboard(magnet).then((ok) => {
      if (ok) {
        setCopiedId(id);
        setMagnetNotice(
          "Lien Magnet copié ! Si aucune app ne s'ouvre, collez-le dans qBittorrent, Flud, LibreTorrent ou Stremio."
        );
        window.setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
        }, 2200);
      } else {
        setMagnetNotice(
          "Si le lien ne s'ouvre pas, utilisez Copier puis collez-le dans qBittorrent, Flud ou Stremio."
        );
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Téléchargements"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/82 backdrop-blur-[6px]"
    >
      <div className="flex max-h-[88dvh] w-[min(680px,100%)] flex-col overflow-hidden rounded-t-[18px] border border-[#262632] bg-[#101015] shadow-[0_-18px_50px_rgba(0,0,0,0.6)]">
        {/* Head */}
        <div className="flex items-start justify-between gap-2.5 px-4 pb-2 pt-3.5">
          <div className="min-w-0">
            <div className="text-[1rem] font-extrabold leading-tight text-white">
              Télécharger · {item.title}
            </div>
            <div className="mt-1 text-[0.76rem] text-zinc-400">
              {tab === "direct"
                ? `Liens directs 1Flow${isTv ? ` · S${pad2(season)} E${pad2(safeEpisode)}` : ""} — téléchargement sans passer par les pages de pub`
                : `Sources Magnet (Torrentio · Comet)${isTv ? ` · S${pad2(season)} E${pad2(safeEpisode)}` : ""}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[34px] shrink-0 cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-sm font-bold text-white transition-colors hover:border-zinc-500"
          >
            ✕
          </button>
        </div>

        {/* TV selectors */}
        {isTv && (
          <div className="flex flex-wrap gap-2 px-4 pb-2.5 pt-1">
            <select
              value={season}
              aria-label="Saison"
              onChange={(e) => {
                setSeason(Number(e.target.value) || 1);
                setEpisode(1);
              }}
              className="min-h-[36px] flex-1 cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-[0.8rem] text-white outline-none"
            >
              {counts.map((epCount, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  Saison {idx + 1} ({epCount} ép.)
                </option>
              ))}
            </select>
            <select
              value={safeEpisode}
              aria-label="Épisode"
              onChange={(e) => setEpisode(Number(e.target.value) || 1)}
              className="min-h-[36px] flex-1 cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-[0.8rem] text-white outline-none"
            >
              {Array.from({ length: maxEp }, (_, idx) => idx + 1).map((ep) => (
                <option key={ep} value={ep}>
                  Épisode {ep}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-[#20202b] px-4 pb-2.5 pt-1">
          <button
            type="button"
            onClick={() => setTab("direct")}
            className={`min-h-[36px] flex-1 cursor-pointer rounded-[9px] border px-3 text-[0.8rem] font-bold transition-colors ${
              tab === "direct"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-300 hover:border-zinc-500"
            }`}
          >
            ⬇ Direct (1Flow)
          </button>
          <button
            type="button"
            onClick={() => setTab("magnet")}
            className={`min-h-[36px] flex-1 cursor-pointer rounded-[9px] border px-3 text-[0.8rem] font-bold transition-colors ${
              tab === "magnet"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-300 hover:border-zinc-500"
            }`}
          >
            🧲 Magnet (0 pub)
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-[18px] pt-2.5">
          {dlLoading && (
            <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
              Chargement des liens…
            </p>
          )}

          {!dlLoading && dlError && (
            <div className="space-y-3 px-1 py-2">
              <p className="text-[0.82rem] text-zinc-400">
                Impossible de charger les liens directs ({dlError}).
              </p>
              <button
                type="button"
                onClick={() => void loadPack()}
                className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-[#e50914]"
              >
                ↻ Réessayer
              </button>
            </div>
          )}

          {!dlLoading && !dlError && dlPack && tab === "direct" && (
            <>
              {usedFallbackPack && directLinks.length > 0 && (
                <div className="mb-2 rounded-[9px] border border-amber-700/50 bg-amber-950/35 px-3 py-2 text-[0.74rem] text-amber-200">
                  Liens Saison 1 / Pack complet affichés pour cette série. Pour cet épisode exact,
                  utilisez l&apos;onglet <strong className="text-white">Magnet</strong>.
                </div>
              )}
              {directLinks.length === 0 ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] leading-relaxed text-zinc-400">
                    {isTv
                      ? "Aucun lien direct 1Flow pour cette série — utilisez les liens Magnet qui couvrent toutes les saisons et épisodes."
                      : "Aucun lien direct 1Flow pour ce film."}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("magnet")}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white transition-colors hover:border-[#e50914]"
                  >
                    🧲 Essayer l&apos;onglet Magnet
                  </button>
                </div>
              ) : (
                <>
                  {directLinks.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="my-[7px] flex items-center gap-2.5 rounded-[10px] border border-[#23232e] bg-[#15151c] px-3 py-2.5 text-zinc-200 no-underline transition-colors hover:border-[#e50914]/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.84rem] font-semibold text-white">
                          {link.label}
                        </span>
                        <small className="block truncate text-[0.72rem] text-zinc-400">
                          {link.host}
                        </small>
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[0.76rem] font-bold text-[#e50914]">
                        Ouvrir ↗
                      </span>
                    </a>
                  ))}
                  <p className="px-1 pt-2 text-[0.76rem] leading-relaxed text-zinc-400">
                    {directLinks.length} lien(s) direct(s) nettoyés (trackers supprimés). Pour{" "}
                    <strong className="text-emerald-300">0 pub garanti</strong>, utilisez
                    l&apos;onglet <strong className="text-white">Magnet</strong> ou un bloqueur
                    comme Brave / uBlock Origin.
                  </p>
                </>
              )}
            </>
          )}

          {!dlLoading && !dlError && dlPack && tab === "magnet" && (
            <>
              {!imdbId ? (
                <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
                  Identifiant IMDB introuvable pour ce titre : les magnets ne sont pas
                  disponibles.
                </p>
              ) : !magnetEntry || magnetEntry.loading ? (
                <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
                  Recherche des liens Magnet sur Torrentio et Comet…
                </p>
              ) : magnetEntry.error ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] text-zinc-400">
                    Erreur pendant la recherche des magnets ({magnetEntry.error}).
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchMagnetEntry(true)}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-[#e50914]"
                  >
                    ↻ Réessayer
                  </button>
                </div>
              ) : !magnetEntry.result || magnetEntry.result.items.length === 0 ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] text-zinc-400">
                    Aucun lien Magnet trouvé pour ce titre sur Torrentio et Comet.
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchMagnetEntry(true)}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-[#e50914]"
                  >
                    ↻ Réessayer
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-2 rounded-[9px] border border-[#242430] bg-[#14141b] px-3 py-2 text-[0.74rem] leading-snug text-zinc-300">
                    {magnetNotice ? (
                      <span className="font-medium text-emerald-300">{magnetNotice}</span>
                    ) : (
                      <span>
                        Nécessite une app Torrent (<strong className="text-white">qBittorrent</strong>,{" "}
                        <strong className="text-white">Flud</strong>,{" "}
                        <strong className="text-white">LibreTorrent</strong> ou{" "}
                        <strong className="text-white">Stremio</strong>). Cliquer ouvre l&apos;app et copie
                        le lien automatiquement.
                      </span>
                    )}
                  </div>
                  {magnetEntry.result.items.slice(0, MAGNET_LIMIT).map((m, idx) => {
                    const rowId = `${m.infoHash}-${idx}`;
                    const isCopied = copiedId === rowId;
                    return (
                      <div key={rowId} className="my-[7px] flex items-stretch gap-2">
                        <a
                          href={m.magnet}
                          onClick={() => handleMagnetClick(m.magnet, rowId)}
                          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border bg-[#15151c] px-3 py-2.5 text-zinc-200 no-underline transition-colors ${
                            isCopied
                              ? "border-emerald-500/70"
                              : "border-[#23232e] hover:border-[#e50914]/70"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.82rem] font-semibold text-white">
                              {m.label}
                            </span>
                            <small className="block truncate text-[0.71rem] text-zinc-400">
                              {m.meta || "Magnet"}
                            </small>
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap text-[0.75rem] font-bold ${
                              isCopied ? "text-emerald-400" : "text-[#e50914]"
                            }`}
                          >
                            {isCopied ? "Copié ✓" : "🧲 Ouvrir"}
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(m.magnet, rowId)}
                          className={`min-w-[70px] shrink-0 cursor-pointer whitespace-nowrap rounded-[10px] border px-2.5 text-[0.72rem] font-bold transition-colors ${
                            isCopied
                              ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-300"
                              : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-[#e50914] hover:text-white"
                          }`}
                        >
                          {isCopied ? "Copié ✓" : "Copier"}
                        </button>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
                    <p className="text-[0.74rem] leading-relaxed text-zinc-400">
                      {magnetEntry.result.items.length > MAGNET_LIMIT
                        ? `Top ${MAGNET_LIMIT} sur ${magnetEntry.result.items.length} liens Magnet`
                        : `${magnetEntry.result.items.length} lien(s) Magnet`}{" "}
                      ·{" "}
                      {magnetEntry.result.sources
                        .map((s) => `${s.addon} ${s.err ? "indispo" : s.count}`)
                        .join(" · ")}{" "}
                      — les mieux seedés d&apos;abord.
                    </p>
                    <button
                      type="button"
                      onClick={() => fetchMagnetEntry(true)}
                      className="min-h-[30px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-[0.72rem] font-semibold text-zinc-200 hover:border-[#e50914]"
                    >
                      ↻ Actualiser
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
