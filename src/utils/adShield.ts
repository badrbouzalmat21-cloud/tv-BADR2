import { useEffect, useState } from "react";

export type ShieldMode = "auto" | "strict";

export const SHIELD_MODE_KEY = "tv_badr_shield_mode_v1";

export const SANDBOX_FLAGS =
  "allow-scripts allow-same-origin allow-forms allow-presentation allow-pointer-lock";

export const COBALT_SANDBOX_FLAGS =
  "allow-scripts allow-same-origin allow-forms allow-presentation";

const AD_PARAM_NAMES = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "aff",
  "aff_id",
  "affiliate",
  "click_id",
  "clickid",
  "pop",
  "popunder",
  "popup",
  "subid",
  "sub_id",
  "zoneid",
  "bannerid",
  "adid",
]);

const KNOWN_AD_HOST_FRAGMENTS = [
  "doubleclick.",
  "googlesyndication.",
  "popads.",
  "popcash.",
  "propellerads.",
  "exoclick.",
  "adsterra.",
  "juicyads.",
  "trafficjunky.",
  "hilltopads.",
  "onclickalgo.",
  "monetag.",
  "clickadu.",
  "evadav.",
  "richads.",
  "galaksion.",
  "a-ads.",
];

export function isKnownAdHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return KNOWN_AD_HOST_FRAGMENTS.some((frag) => host.includes(frag));
  } catch {
    return false;
  }
}

export function sanitizeExternalUrl(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!/^https?:\/\//i.test(s)) return "";
  if (isKnownAdHost(s)) return "";
  try {
    const parsed = new URL(s);
    const toDelete: string[] = [];
    parsed.searchParams.forEach((_val, key) => {
      if (AD_PARAM_NAMES.has(key.toLowerCase())) {
        toDelete.push(key);
      }
    });
    for (const key of toDelete) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return s;
  }
}

export function shouldSandboxIframe(
  _mode: ShieldMode,
  provider: "p1" | "p2" | "p3"
): boolean {
  // Source 1 (Cinejoy/vedge) uses a native <video> element, never an iframe
  if (provider === "p3") return false;
  // Anti-pub stays permanently ON: Source 2 (Cobalt) and Source 3 (frameXTV) are always sandboxed
  return true;
}

type ShieldListener = (count: number) => void;

let blockedCount = 0;
let guardInstalled = false;
const listeners = new Set<ShieldListener>();

function emitBlocked() {
  blockedCount += 1;
  listeners.forEach((fn) => fn(blockedCount));
}

export function getBlockedCount(): number {
  return blockedCount;
}

export function installPopupGuard(): () => void {
  if (typeof window === "undefined") return () => {};
  if (guardInstalled) return () => {};

  const originalOpen = window.open;
  const wrappedOpen: typeof window.open = function (
    url?: string | URL,
    target?: string,
    features?: string
  ) {
    // Block all scripted popups/pop-unders triggered inside our app origin
    void target;
    void features;
    if (url) {
      emitBlocked();
    } else {
      emitBlocked();
    }
    return null;
  };

  const onClickCapture = (ev: MouseEvent) => {
    const target = ev.target as Element | null;
    const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!anchor) return;
    if (isKnownAdHost(anchor.href)) {
      ev.preventDefault();
      ev.stopPropagation();
      emitBlocked();
    }
  };

  try {
    window.open = wrappedOpen;
    document.addEventListener("click", onClickCapture, true);
    guardInstalled = true;
  } catch {
    // ignore read-only window.open environments
  }

  return () => {
    try {
      if (guardInstalled) {
        window.open = originalOpen;
        document.removeEventListener("click", onClickCapture, true);
        guardInstalled = false;
      }
    } catch {
      // ignore
    }
  };
}

export function useBlockedCount(): number {
  const [count, setCount] = useState(blockedCount);
  useEffect(() => {
    const fn: ShieldListener = (next) => setCount(next);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return count;
}
