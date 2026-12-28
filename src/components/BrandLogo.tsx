interface BrandLogoProps {
  compact?: boolean;
  watermark?: boolean;
  onClick?: () => void;
}

export function BrandLogo({
  compact = false,
  watermark = false,
  onClick,
}: BrandLogoProps) {
  const inner = (
    <>
      <span
        className={`font-display inline-flex items-center font-extrabold leading-none tracking-[-0.03em] text-white ${
          watermark
            ? "text-[0.82rem] sm:text-[0.98rem]"
            : compact
              ? "text-[1.05rem]"
              : "text-[1.28rem] sm:text-[1.4rem]"
        }`}
      >
        TV
        <svg
          className={`mx-[1px] shrink-0 ${
            watermark
              ? "h-[8px] w-[10px] sm:h-[10px] sm:w-[12px]"
              : compact
                ? "h-[10px] w-[12px]"
                : "h-[12px] w-[15px] sm:h-[13px] sm:w-[16px]"
          }`}
          viewBox="0 0 22 18"
          aria-hidden="true"
        >
          <polygon points="3,4 21,4 1,16" fill="#e50914" />
        </svg>
        BADR
      </span>
      <span
        className={`mt-[2px] font-medium uppercase tracking-[0.26em] ${
          watermark
            ? "text-[4.5px] text-zinc-200 sm:text-[5.5px]"
            : compact
              ? "text-[6px] text-zinc-400"
              : "text-[6.5px] text-zinc-400 sm:text-[7px]"
        }`}
      >
        FILM &amp; STREAMING
      </span>
    </>
  );

  if (watermark) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none inline-flex select-none flex-col items-center leading-none opacity-55 drop-shadow-[0_1px_6px_rgba(0,0,0,0.92)]"
      >
        {inner}
      </div>
    );
  }

  if (compact) {
    return <span className="inline-flex flex-col items-center leading-none">{inner}</span>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer flex-col items-center whitespace-nowrap border-0 bg-transparent py-1 leading-none transition-opacity hover:opacity-85"
      aria-label="Accueil TV-BADR"
    >
      {inner}
    </button>
  );
}
