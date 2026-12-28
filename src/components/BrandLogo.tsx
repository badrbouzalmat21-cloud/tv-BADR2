interface BrandLogoProps {
  compact?: boolean;
  onClick?: () => void;
}

export function BrandLogo({ compact = false, onClick }: BrandLogoProps) {
  const inner = (
    <>
      <span
        className={`inline-flex items-center font-extrabold leading-none tracking-[-0.03em] text-white ${
          compact ? "text-[1.05rem]" : "text-[1.4rem]"
        }`}
      >
        TV
        <svg
          className={`mx-[1px] shrink-0 ${compact ? "h-[10px] w-[12px]" : "h-[13px] w-[16px]"}`}
          viewBox="0 0 22 18"
          aria-hidden="true"
        >
          <polygon points="3,4 21,4 1,16" fill="#e50914" />
        </svg>
        BADR
      </span>
      <span
        className={`mt-[3px] font-medium uppercase tracking-[0.26em] text-zinc-400 ${
          compact ? "text-[6px]" : "text-[7px]"
        }`}
      >
        FILM &amp; STREAMING
      </span>
    </>
  );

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
