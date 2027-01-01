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
            ? "text-[0.98rem] sm:text-[1.16rem] md:text-[1.28rem]"
            : compact
              ? "text-[1.05rem]"
              : "text-[1.28rem] sm:text-[1.4rem]"
        }`}
      >
        TV
        <svg
          className={`mx-[1px] shrink-0 ${
            watermark
              ? "h-[10px] w-[12px] sm:h-[11px] sm:w-[14px] md:h-[12px] md:w-[15px]"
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
        className={`mt-[2px] font-semibold uppercase tracking-[0.26em] ${
          watermark
            ? "text-[5.5px] text-zinc-100 sm:text-[6.2px] md:text-[6.8px]"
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
      <svg
        aria-hidden="true"
        viewBox="0 0 170 44"
        shapeRendering="geometricPrecision"
        textRendering="geometricPrecision"
        className="pointer-events-none block w-auto select-none"
        style={{ background: "transparent", height: "clamp(22px, 3.1vmin, 38px)", direction: "ltr" }}
      >
        <g opacity="0.82">
          <text
            x="55"
            y="26"
            textAnchor="end"
            fill="#ffffff"
            stroke="rgba(0,0,0,0.48)"
            strokeWidth="2"
            strokeLinejoin="round"
            paintOrder="stroke fill"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "26px",
              fontWeight: 800,
              letterSpacing: "-0.7px",
            }}
          >
            TV
          </text>
          <polygon
            points="3,3 21,3 1,16"
            transform="translate(57, 10) scale(0.95)"
            fill="#e50914"
            stroke="rgba(0,0,0,0.35)"
            strokeWidth="0.9"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          <text
            x="80"
            y="26"
            textAnchor="start"
            fill="#ffffff"
            stroke="rgba(0,0,0,0.48)"
            strokeWidth="2"
            strokeLinejoin="round"
            paintOrder="stroke fill"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "26px",
              fontWeight: 800,
              letterSpacing: "-0.7px",
            }}
          >
            BADR
          </text>
          <text
            x="85"
            y="38"
            textAnchor="middle"
            fill="#f4f4f5"
            stroke="rgba(0,0,0,0.55)"
            strokeWidth="1.2"
            strokeLinejoin="round"
            paintOrder="stroke fill"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "7.2px",
              fontWeight: 600,
              letterSpacing: "2.3px",
            }}
          >
            FILM &amp; STREAMING
          </text>
        </g>
      </svg>
    );
  }

  if (compact) {
    return (
      <span dir="ltr" className="inline-flex flex-col items-center leading-none">
        {inner}
      </span>
    );
  }

  return (
    <button
      type="button"
      dir="ltr"
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer flex-col items-center whitespace-nowrap border-0 bg-transparent py-1 leading-none transition-opacity hover:opacity-85"
      aria-label="Accueil TV-BADR"
    >
      {inner}
    </button>
  );
}

/**
 * Crisp 4K transparent vector TB monogram (matches /icon-64.png with no black box)
 * designed for the bottom-right corner of the video stream.
 */
export function TbWatermark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      shapeRendering="geometricPrecision"
      className="pointer-events-none block select-none"
      style={{
        background: "transparent",
        height: "clamp(24px, 3.2vmin, 40px)",
        width: "clamp(24px, 3.2vmin, 40px)",
      }}
    >
      <g opacity="0.86">
        {/* Red T with diagonal play cuts */}
        <path
          d="M15 24 H64 L44 36 V69 L31 77 V36 H15 Z"
          fill="#e50914"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth="1.6"
          strokeLinejoin="round"
          paintOrder="stroke fill"
        />
        {/* White B forming the transparent center play-triangle cutout */}
        <path
          d="M64 24 C77 24 85 30 85 39 C85 45 81 49 75 51 C82 53 86 58 86 65 C86 73 78 79 65 79 H44 V65 L66 51 L44 36 Z"
          fill="#ffffff"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth="1.6"
          strokeLinejoin="round"
          paintOrder="stroke fill"
        />
      </g>
    </svg>
  );
}
