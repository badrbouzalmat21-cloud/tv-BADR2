import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Tv } from "lucide-react";
import type { CatalogItem } from "../data/catalog";
import { UI_COPY, type AppLang } from "../utils/i18n";

export type PlatformKey =
  | "all"
  | "netflix"
  | "max"
  | "disney"
  | "prime"
  | "apple"
  | "shahid";

export interface PlatformDef {
  key: PlatformKey;
  label: string;
  fullLabel: string;
  glow: string;
  activeBorder: string;
  activeBg: string;
  activeTextClass: string;
  rippleBg: string;
  iconBg: string;
  icon: ReactNode;
}

// Curated mapping against real TV-BADR catalog keys ("movie:id" / "tv:id")
const PLATFORM_KEYS: Record<Exclude<PlatformKey, "all">, Set<string>> = {
  netflix: new Set([
    "tv:1396", // Breaking Bad
    "tv:66732", // Stranger Things
    "tv:93405", // Squid Game
    "tv:71446", // La Casa de Papel
    "tv:60574", // Peaky Blinders
    "tv:70523", // Dark
    "tv:60059", // Better Call Saul
    "tv:71912", // The Witcher
    "tv:96677", // Lupin
    "tv:94605", // Arcane
    "tv:105248", // Cyberpunk: Edgerunners
    "tv:42009", // Black Mirror
    "tv:63351", // Narcos
    "tv:80968", // Narcos: Mexico
    "tv:69740", // Ozark
    "tv:67744", // Mindhunter
    "tv:87739", // The Queen's Gambit
    "tv:65494", // The Crown
    "tv:110316", // Alice in Borderland
    "tv:99966", // All of Us Are Dead
    "tv:70593", // Kingdom
    "tv:76669", // Elite
    "tv:72844", // The Haunting of Hill House
    "tv:111110", // One Piece (Live Action)
    "tv:116135", // Vikings: Valhalla
    "tv:67178", // Daredevil
    "tv:61889", // The Punisher
    "tv:114410", // Chainsaw Man
    "tv:1429", // Attack on Titan
    "tv:13916", // Death Note
    "tv:31910", // Naruto
    "tv:37854", // One Piece
    "tv:85937", // Demon Slayer
    "tv:95479", // Jujutsu Kaisen
    "tv:127532", // Solo Leveling
    "tv:88803", // Vinland Saga
    "movie:77338", // Intouchables
    "movie:68718", // Django Unchained
    "movie:496243", // Parasite
    "movie:569094", // Across the Spider-Verse
    "movie:324857", // Into the Spider-Verse
    "movie:458156", // John Wick 3
    "movie:10045", // Banlieue 13
    "movie:6977", // No Country for Old Men
    "movie:11324", // Shutter Island
    "movie:244786", // Whiplash
    "movie:242582", // Nightcrawler
    "movie:1949", // Zodiac
    "movie:210577", // Gone Girl
    "movie:37799", // The Social Network
    "movie:146233", // Prisoners
    "movie:197", // Braveheart
    "movie:629", // The Usual Suspects
    "movie:680", // Pulp Fiction
    "movie:807", // Se7en
    "movie:550", // Fight Club
  ]),
  max: new Set([
    "tv:1399", // Game of Thrones
    "tv:100088", // The Last of Us
    "tv:94997", // House of the Dragon
    "tv:87108", // Chernobyl
    "tv:1398", // The Sopranos
    "tv:1438", // The Wire
    "tv:4613", // Band of Brothers
    "tv:46648", // True Detective
    "tv:76331", // Succession
    "tv:194764", // The Penguin
    "tv:63247", // Westworld
    "tv:1621", // Boardwalk Empire
    "tv:111803", // The White Lotus
    "tv:1274", // Six Feet Under
    "tv:54344", // The Leftovers
    "tv:66276", // The Night Of
    "tv:115004", // Mare of Easttown
    "tv:70453", // Sharp Objects
    "tv:60625", // Rick and Morty
    "tv:41727", // Banshee
    "tv:73544", // Warrior
    "tv:1668", // Friends
    "movie:693134", // Dune: Part Two
    "movie:438631", // Dune
    "movie:414906", // The Batman
    "movie:475557", // Joker
    "movie:155", // The Dark Knight
    "movie:49026", // The Dark Knight Rises
    "movie:272", // Batman Begins
    "movie:27205", // Inception
    "movie:157336", // Interstellar
    "movie:603", // The Matrix
    "movie:604", // The Matrix Reloaded
    "movie:671", // Harry Potter
    "movie:120", // LOTR: Fellowship
    "movie:121", // LOTR: Two Towers
    "movie:122", // LOTR: Return of the King
    "movie:76341", // Mad Max: Fury Road
    "movie:335984", // Blade Runner 2049
    "movie:78", // Blade Runner
    "movie:278", // Shawshank Redemption
    "movie:769", // Goodfellas
    "movie:1124", // The Prestige
    "movie:524", // Casino
    "movie:1422", // The Departed
    "movie:273481", // Sicario
    "movie:329865", // Arrival
    "movie:374720", // Dunkirk
  ]),
  disney: new Set([
    "tv:84958", // Loki
    "tv:83867", // Andor
    "tv:82856", // The Mandalorian
    "tv:136315", // The Bear
    "tv:126308", // Shōgun
    "tv:4607", // Lost
    "tv:4087", // The X-Files
    "tv:1622", // Supernatural
    "tv:1973", // 24
    "tv:1407", // Homeland
    "tv:46533", // The Americans
    "tv:1409", // Sons of Anarchy
    "tv:1405", // Dexter
    "tv:67178", // Daredevil
    "tv:246", // Avatar: The Last Airbender
    "tv:46298", // Hunter x Hunter
    "movie:533535", // Deadpool & Wolverine
    "movie:293660", // Deadpool
    "movie:383498", // Deadpool 2
    "movie:19995", // Avatar
    "movie:76600", // Avatar: The Way of Water
    "movie:299534", // Avengers: Endgame
    "movie:299536", // Avengers: Infinity War
    "movie:634649", // Spider-Man: No Way Home
    "movie:11", // Star Wars: A New Hope
    "movie:1891", // The Empire Strikes Back
    "movie:1892", // Return of the Jedi
    "movie:85", // Raiders of the Lost Ark
    "movie:348", // Alien
    "movie:679", // Aliens
    "movie:354912", // Coco
    "movie:10681", // WALL-E
    "movie:8587", // The Lion King
    "movie:129", // Spirited Away
    "movie:128", // Princess Mononoke
    "movie:359724", // Ford v Ferrari
    "movie:281957", // The Revenant
    "movie:286217", // The Martian
    "movie:44214", // Black Swan
    "movie:597", // Titanic
    "movie:197", // Braveheart
    "movie:949", // Heat
  ]),
  prime: new Set([
    "tv:76479", // The Boys
    "tv:95557", // Invincible
    "tv:106379", // Fallout
    "tv:108978", // Reacher
    "tv:63639", // The Expanse
    "tv:62560", // Mr. Robot
    "tv:67070", // Fleabag
    "tv:2316", // The Office
    "tv:73586", // Yellowstone
    "tv:19885", // Sherlock
    "tv:1920", // Twin Peaks
    "tv:1705", // Fringe
    "tv:1411", // Person of Interest
    "tv:40008", // Hannibal
    "tv:1436", // Justified
    "tv:1414", // The Shield
    "tv:124364", // From
    "tv:69478", // The Handmaid's Tale
    "tv:37680", // Suits
    "tv:46952", // The Blacklist
    "tv:60622", // Fargo
    "movie:872585", // Oppenheimer
    "movie:558449", // Gladiator II
    "movie:98", // Gladiator
    "movie:603692", // John Wick: Chapter 4
    "movie:324552", // John Wick: Chapter 2
    "movie:458156", // John Wick: Chapter 3
    "movie:245891", // John Wick
    "movie:361743", // Top Gun: Maverick
    "movie:106646", // The Wolf of Wall Street
    "movie:16869", // Inglourious Basterds
    "movie:107", // Snatch
    "movie:280", // Terminator 2
    "movie:105", // Back to the Future
    "movie:329", // Jurassic Park
    "movie:238", // The Godfather
    "movie:240", // The Godfather Part II
    "movie:111", // Scarface
    "movie:13", // Forrest Gump
    "movie:497", // The Green Mile
    "movie:857", // Saving Private Ryan
    "movie:424", // Schindler's List
    "movie:530915", // 1917
    "movie:545611", // Everything Everywhere All at Once
    "movie:264660", // Ex Machina
    "movie:152601", // Her
    "movie:313369", // La La Land
  ]),
  apple: new Set([
    "tv:95396", // Severance
    "tv:125988", // Silo
    "tv:97546", // Ted Lasso
    "tv:95480", // Slow Horses
    "tv:155537", // Black Bird
    "tv:1104", // Mad Men (curated prestige)
    "tv:4613", // Band of Brothers
    "tv:67744", // Mindhunter
    "tv:76331", // Succession
    "tv:136315", // The Bear
    "tv:87108", // Chernobyl
    "tv:124364", // From
    "movie:872585", // Oppenheimer
    "movie:693134", // Dune: Part Two
    "movie:438631", // Dune
    "movie:335984", // Blade Runner 2049
    "movie:244786", // Whiplash
    "movie:329865", // Arrival
    "movie:264660", // Ex Machina
    "movie:152601", // Her
    "movie:313369", // La La Land
    "movie:38", // Eternal Sunshine
    "movie:37165", // The Truman Show
    "movie:453", // A Beautiful Mind
    "movie:489", // Good Will Hunting
    "movie:1402", // The Pursuit of Happyness
    "movie:374720", // Dunkirk
    "movie:530915", // 1917
    "movie:359724", // Ford v Ferrari
    "movie:157336", // Interstellar
    "movie:27205", // Inception
    "movie:77", // Memento
    "movie:1124", // The Prestige
    "movie:129", // Spirited Away
    "movie:372058", // Your Name
    "movie:545611", // Everything Everywhere All at Once
  ]),
  shahid: new Set([
    "tv:74823", // Çukur (Turkish blockbuster)
    "tv:44217", // Vikings
    "tv:116135", // Vikings: Valhalla
    "tv:2288", // Prison Break
    "tv:71446", // La Casa de Papel
    "tv:60574", // Peaky Blinders
    "tv:61068", // Gomorrah
    "tv:73671", // Suburra
    "tv:73544", // Warrior
    "tv:41727", // Banshee
    "tv:63351", // Narcos
    "tv:80968", // Narcos: Mexico
    "tv:1427", // Broadchurch
    "tv:1426", // Luther
    "tv:19885", // Sherlock
    "tv:96677", // Lupin
    "tv:1402", // The Walking Dead
    "tv:46260", // Naruto
    "tv:31910", // Naruto Shippuden
    "tv:37854", // One Piece
    "tv:1429", // Attack on Titan
    "tv:13916", // Death Note
    "tv:85937", // Demon Slayer
    "tv:95479", // Jujutsu Kaisen
    "movie:10045", // Banlieue 13
    "movie:98", // Gladiator
    "movie:558449", // Gladiator II
    "movie:111", // Scarface
    "movie:238", // The Godfather
    "movie:240", // The Godfather Part II
    "movie:949", // Heat
    "movie:245891", // John Wick
    "movie:603692", // John Wick 4
    "movie:101", // Léon: The Professional
    "movie:640", // Catch Me If You Can
    "movie:77338", // Intouchables
    "movie:423", // The Pianist
    "movie:769", // Goodfellas
    "movie:524", // Casino
    "movie:103", // Taxi Driver
  ]),
};

const PLATFORM_REGEX: Partial<Record<Exclude<PlatformKey, "all">, RegExp>> = {
  netflix: /stranger things|squid game|casa de papel|bridgerton|witcher|narcos|ozark|black mirror|peaky blinders|lupin|arcane|wednesday|mindhunter|dark|berlin|cobra kai|you\b|crown|queen's gambit|el camino|extraction|irishman|glass onion/i,
  max: /game of thrones|house of the dragon|last of us|sopranos|the wire|succession|chernobyl|white lotus|true detective|westworld|euphoria|penguin|barry|dune|batman|joker|harry potter|matrix|lord of the rings|hobbit/i,
  disney: /avengers|spider-man|iron man|thor|captain america|black panther|guardians|deadpool|wolverine|loki|wandavision|mandalorian|andor|ahsoka|star wars|avatar|pixar|toy story|incredibles|lion king|frozen|moana|coco|sh[oō]gun|the bear|simpsons|alien/i,
  prime: /the boys|invincible|fallout|reacher|rings of power|wheel of time|jack ryan|citadel|expanse|fleabag|good omens|mr\.?\s?robot|gen v|john wick|top gun|oppenheimer|gladiator/i,
  apple: /severance|ted lasso|silo|slow horses|foundation|morning show|for all mankind|black bird|presumed innocent|shrinking|masters of the air|killers of the flower moon|napoleon|coda|pachinko|dark matter/i,
  shahid: /çukur|cukur|ertugrul|osman|yargi|gaddar|aile|bahar|sefirin|al hayba|hayba|ramadan|bab al|cairo|egypt|arab|maroc|moroc|casablanca|istanbul|turk|banlieue|gomorrah|suburra|prison break/i,
};

export function matchesPlatform(item: CatalogItem, platform: PlatformKey): boolean {
  if (platform === "all") return true;
  if (item.platforms && item.platforms.includes(platform)) return true;
  const key = `${item.type}:${item.id}`;
  if (PLATFORM_KEYS[platform].has(key)) return true;
  const re = PLATFORM_REGEX[platform];
  if (!re) return false;
  return re.test(item.title) || (item.country ? re.test(item.country) : false);
}

// Crisp 100% internal inline SVG marks — zero external images or assets
export const PLATFORMS: PlatformDef[] = [
  {
    key: "all",
    label: "Tout",
    fullLabel: "Toutes les plateformes",
    glow: "hover:shadow-[0_6px_20px_rgba(229,9,20,0.44),inset_0_1px_0_rgba(255,255,255,0.34)]",
    activeBorder: "border-[#ff4752]",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(240,22,34,0.92)_0%,rgba(195,8,18,0.90)_58%,rgba(128,4,10,0.94)_100%)] shadow-[0_8px_24px_rgba(229,9,20,0.58),inset_0_1px_1px_rgba(255,255,255,0.48)]",
    activeTextClass: "text-white",
    rippleBg: "bg-[#ff2e3a]",
    iconBg:
      "bg-[linear-gradient(145deg,#ff2d38_0%,#d40914_65%,#8c040b_100%)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_2px_6px_rgba(229,9,20,0.45)]",
    icon: <Tv className="h-[13px] w-[13px] text-white" strokeWidth={2.3} />,
  },
  {
    key: "netflix",
    label: "Netflix",
    fullLabel: "Netflix",
    glow: "hover:shadow-[0_6px_20px_rgba(229,9,20,0.46),inset_0_1px_0_rgba(255,255,255,0.34)]",
    activeBorder: "border-[#ff3b46]",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(229,9,20,0.92)_0%,rgba(178,7,16,0.92)_62%,rgba(110,4,10,0.95)_100%)] shadow-[0_8px_24px_rgba(229,9,20,0.62),inset_0_1px_1px_rgba(255,255,255,0.42)]",
    activeTextClass: "text-white",
    rippleBg: "bg-[#e50914]",
    iconBg: "bg-[linear-gradient(145deg,#1d1415_0%,#0c0c0f_100%)] ring-1 ring-[#e50914]/45",
    icon: (
      <svg viewBox="0 0 24 24" className="h-[14px] w-[14px]" aria-hidden="true">
        <path d="M5.5 3h3.6v18H5.5V3z" fill="#b20710" />
        <path d="M14.9 3h3.6v18h-3.6V3z" fill="#b20710" />
        <path d="M5.5 3h3.6l9.4 18h-3.6L5.5 3z" fill="#ff1e29" />
      </svg>
    ),
  },
  {
    key: "max",
    label: "HBO / Max",
    fullLabel: "HBO / Max",
    glow: "hover:shadow-[0_6px_20px_rgba(45,85,255,0.48),inset_0_1px_0_rgba(255,255,255,0.34)]",
    activeBorder: "border-[#60a5fa]",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(49,84,255,0.92)_0%,rgba(24,52,208,0.92)_60%,rgba(12,26,120,0.95)_100%)] shadow-[0_8px_24px_rgba(45,85,255,0.62),inset_0_1px_1px_rgba(255,255,255,0.44)]",
    activeTextClass: "text-white",
    rippleBg: "bg-[#3b66ff]",
    iconBg:
      "bg-[linear-gradient(145deg,#1f36d4_0%,#0b1a8a_100%)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.32)]",
    icon: (
      <svg viewBox="0 0 36 16" className="h-[11px] w-[22px]" aria-hidden="true">
        <text
          x="18"
          y="12"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="11.5"
          fontWeight="800"
          fontFamily="Plus Jakarta Sans, Inter, system-ui, sans-serif"
          letterSpacing="-0.5"
        >
          max
        </text>
      </svg>
    ),
  },
  {
    key: "disney",
    label: "Disney+",
    fullLabel: "Disney+",
    glow: "hover:shadow-[0_6px_20px_rgba(14,165,233,0.46),inset_0_1px_0_rgba(255,255,255,0.34)]",
    activeBorder: "border-[#7dd3fc]",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(18,118,224,0.92)_0%,rgba(14,68,166,0.92)_60%,rgba(7,30,84,0.96)_100%)] shadow-[0_8px_24px_rgba(14,135,233,0.58),inset_0_1px_1px_rgba(255,255,255,0.44)]",
    activeTextClass: "text-white",
    rippleBg: "bg-[#38bdf8]",
    iconBg:
      "bg-[linear-gradient(145deg,#163878_0%,#071530_100%)] shadow-[inset_0_1px_1px_rgba(147,197,253,0.35)]",
    icon: (
      <svg viewBox="0 0 28 20" className="h-[13px] w-[19px]" aria-hidden="true">
        <path
          d="M3.5 9.2C6.8 3.2 15.8 2.2 21.8 6.4"
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <text
          x="12.5"
          y="16.2"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="10.5"
          fontWeight="800"
          fontFamily="Plus Jakarta Sans, Inter, system-ui, sans-serif"
          letterSpacing="-0.4"
        >
          D+
        </text>
        <circle cx="22.4" cy="6.6" r="1.3" fill="#e0f2fe" />
      </svg>
    ),
  },
  {
    key: "prime",
    label: "Prime",
    fullLabel: "Prime Video",
    glow: "hover:shadow-[0_6px_20px_rgba(0,168,225,0.48),inset_0_1px_0_rgba(255,255,255,0.34)]",
    activeBorder: "border-[#67e8f9]",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(0,180,238,0.92)_0%,rgba(0,132,196,0.92)_58%,rgba(0,78,130,0.95)_100%)] shadow-[0_8px_24px_rgba(0,168,225,0.62),inset_0_1px_1px_rgba(255,255,255,0.46)]",
    activeTextClass: "text-white",
    rippleBg: "bg-[#00b8f0]",
    iconBg:
      "bg-[linear-gradient(145deg,#1ab7f0_0%,#007ab8_100%)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.42)]",
    icon: (
      <svg viewBox="0 0 28 20" className="h-[13px] w-[19px]" aria-hidden="true">
        <path
          d="M11 4.2v7.2l6-3.6-6-3.6z"
          fill="#ffffff"
        />
        <path
          d="M5.5 13.8c4.6 3.1 12.2 3.1 16.8.1"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M20.3 12.4l2.4 1.3-1.2 2.4"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    key: "apple",
    label: "Apple TV+",
    fullLabel: "Apple TV+",
    glow: "hover:shadow-[0_6px_20px_rgba(241,245,249,0.36),inset_0_1px_0_rgba(255,255,255,0.42)]",
    activeBorder: "border-white",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(250,250,255,0.92)_0%,rgba(222,226,236,0.90)_62%,rgba(182,188,202,0.92)_100%)] shadow-[0_8px_24px_rgba(255,255,255,0.42),inset_0_1px_1px_rgba(255,255,255,0.85)]",
    activeTextClass: "text-[#0b0b0f] drop-shadow-none",
    rippleBg: "bg-white",
    iconBg:
      "bg-[linear-gradient(145deg,#2a2a32_0%,#0e0e12_100%)] ring-1 ring-white/25",
    icon: (
      <svg viewBox="0 0 24 24" className="h-[13px] w-[13px]" aria-hidden="true">
        <path
          d="M15.4 3.4c.1 1-.3 2-.9 2.7-.7.8-1.7 1.3-2.7 1.2-.1-1 .4-2 1-2.6.7-.8 1.7-1.3 2.6-1.3z"
          fill="#f4f4f5"
        />
        <path
          d="M18.6 17.5c-.5 1.1-.8 1.6-1.4 2.5-.9 1.3-1.9 2.4-3.1 2.4-1.2 0-1.6-.8-3.1-.8-1.5 0-1.9.8-3.1.8-1.2 0-2.1-1.2-3-2.5-2.1-3.1-2.3-6.7-1-8.6.9-1.4 2.4-2.2 3.8-2.2 1.4 0 2.3.8 3.5.8 1.1 0 1.8-.8 3.5-.8 1.3 0 2.6.7 3.5 1.9-3.1 1.7-2.6 6.1.4 7.5z"
          fill="#f4f4f5"
        />
      </svg>
    ),
  },
  {
    key: "shahid",
    label: "Shahid",
    fullLabel: "Shahid VIP",
    glow: "hover:shadow-[0_6px_20px_rgba(0,224,150,0.46),inset_0_1px_0_rgba(255,255,255,0.34)]",
    activeBorder: "border-[#5ef2c9]",
    activeBg:
      "bg-[linear-gradient(155deg,rgba(0,218,154,0.92)_0%,rgba(0,158,186,0.92)_62%,rgba(44,98,210,0.94)_100%)] shadow-[0_8px_24px_rgba(0,214,174,0.58),inset_0_1px_1px_rgba(255,255,255,0.46)]",
    activeTextClass: "text-white",
    rippleBg: "bg-[#00e096]",
    iconBg:
      "bg-[linear-gradient(135deg,#00e096_0%,#00a8e8_62%,#5b6cfa_100%)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.42)]",
    icon: (
      <svg viewBox="0 0 24 20" className="h-[12px] w-[16px]" aria-hidden="true">
        <circle cx="6.2" cy="7.5" r="2.1" fill="#ffffff" />
        <circle cx="12" cy="7.5" r="2.1" fill="#ffffff" />
        <circle cx="17.8" cy="7.5" r="2.1" fill="#ffffff" />
        <rect x="4.6" y="12.2" width="14.8" height="2.4" rx="1.2" fill="#ffffff" />
      </svg>
    ),
  },
];

interface PlatformHeaderBarProps {
  activePlatform: PlatformKey;
  lang?: AppLang;
  onSelect: (platform: PlatformKey) => void;
}

export function PlatformHeaderBar({
  activePlatform,
  lang = "fr",
  onSelect,
}: PlatformHeaderBarProps) {
  const t = UI_COPY[lang];
  const [pulse, setPulse] = useState<{ key: PlatformKey; token: number } | null>(null);

  const handleClick = (key: PlatformKey, active: boolean) => {
    setPulse({ key, token: Date.now() });
    onSelect(active && key !== "all" ? "all" : key);
  };

  return (
    <div
      role="tablist"
      aria-label={t.allPlatforms}
      className="hidden shrink-0 items-center gap-1.5 lg:flex"
    >
      {PLATFORMS.map((p) => {
        const active = activePlatform === p.key;
        const isPulsing = pulse?.key === p.key;
        const displayLabel =
          p.key === "all" ? t.allLabel : p.label === "HBO / Max" ? "HBO/Max" : p.label;
        const fullTitle = p.key === "all" ? t.allPlatforms : p.fullLabel;
        return (
          <button
            key={p.key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={fullTitle}
            title={fullTitle}
            onClick={() => handleClick(p.key, active)}
            className={`group relative flex h-[40px] w-[40px] shrink-0 cursor-pointer flex-col items-center justify-center rounded-[11px] border transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-[2px] hover:scale-[1.06] active:scale-[0.92] xl:h-[46px] xl:w-[54px] ${p.glow} ${
              active
                ? `${p.activeBorder} ${p.activeBg}`
                : "border-white/[0.13] bg-[linear-gradient(155deg,rgba(255,255,255,0.10)_0%,rgba(255,255,255,0.03)_42%,rgba(11,11,15,0.86)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),inset_0_-1px_0_rgba(0,0,0,0.48),0_4px_12px_rgba(0,0,0,0.42)] hover:border-white/35"
            }`}
          >
            {/* Brand-colored expanding click ripple */}
            {isPulsing && (
              <span
                key={`rip-${pulse.token}`}
                aria-hidden="true"
                className={`platform-ripple pointer-events-none absolute inset-0 rounded-[11px] ${p.rippleBg}`}
              />
            )}
            {/* Glossy light sweep container */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[11px]"
            >
              {isPulsing && (
                <span
                  key={`sh-${pulse.token}`}
                  className="platform-sheen absolute inset-y-0 -left-2 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                />
              )}
              <span className="absolute inset-x-[6px] top-[1px] h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent" />
            </span>
            <span
              key={isPulsing ? `ic-${pulse.token}` : undefined}
              className={`relative z-10 flex h-[22px] w-[22px] items-center justify-center rounded-[6px] transition-transform duration-200 ease-out group-hover:scale-[1.06] xl:w-[24px] ${p.iconBg} ${
                isPulsing ? "platform-pop" : ""
              }`}
            >
              {p.icon}
            </span>
            <span
              className={`relative z-10 mt-[2px] hidden max-w-[50px] truncate text-[0.55rem] font-semibold leading-none tracking-[0.01em] transition-colors xl:block ${
                active ? p.activeTextClass : "text-zinc-300 group-hover:text-white"
              }`}
            >
              {displayLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface PlatformMobileBarProps {
  activePlatform: PlatformKey;
  lang?: AppLang;
  onSelect: (platform: PlatformKey) => void;
  className?: string;
}

const MOBILE_LABEL: Record<PlatformKey, string> = {
  all: "TOUT",
  netflix: "Netflix",
  max: "HBO /\nMAX",
  disney: "Disney+",
  prime: "Prime",
  apple: "APPLE\nTV+",
  shahid: "Shahid",
};

export function PlatformMobileBar({
  activePlatform,
  lang = "fr",
  onSelect,
  className = "",
}: PlatformMobileBarProps) {
  const t = UI_COPY[lang];
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const slideTimerRef = useRef<number | null>(null);
  const dragState = useRef<{
    active: boolean;
    startX: number;
    startScroll: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScroll: 0, moved: false });

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isSliding, setIsSliding] = useState(false);
  const [pulse, setPulse] = useState<{ key: PlatformKey; token: number } | null>(null);

  const updateScrollEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(max - el.scrollLeft > 4);
  }, []);

  const handleScroll = useCallback(() => {
    updateScrollEdges();
    setIsSliding(true);
    if (slideTimerRef.current !== null) window.clearTimeout(slideTimerRef.current);
    slideTimerRef.current = window.setTimeout(() => setIsSliding(false), 180);
  }, [updateScrollEdges]);

  useEffect(() => {
    updateScrollEdges();
    window.addEventListener("resize", updateScrollEdges);
    const id = window.setTimeout(updateScrollEdges, 80);
    return () => {
      window.removeEventListener("resize", updateScrollEdges);
      window.clearTimeout(id);
      if (slideTimerRef.current !== null) window.clearTimeout(slideTimerRef.current);
    };
  }, [updateScrollEdges]);

  // Smoothly center the active capsule when changed
  useEffect(() => {
    const btn = itemRefs.current[activePlatform];
    const el = scrollerRef.current;
    if (!btn || !el) return;
    if (el.scrollWidth <= el.clientWidth) return;
    const target =
      btn.offsetLeft - (el.clientWidth - btn.offsetWidth) / 2;
    el.scrollTo({
      left: Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth)),
      behavior: "smooth",
    });
  }, [activePlatform]);

  const slideBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    setIsSliding(true);
    el.scrollBy({ left: dir * 180, behavior: "smooth" });
    if (slideTimerRef.current !== null) window.clearTimeout(slideTimerRef.current);
    slideTimerRef.current = window.setTimeout(() => setIsSliding(false), 420);
  };

  // Smooth mouse/pointer drag scrolling for narrow desktop & mobile emulators
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = scrollerRef.current;
    if (!el) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      startScroll: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active || e.pointerType !== "mouse") return;
    const el = scrollerRef.current;
    if (!el) return;
    const dx = e.clientX - dragState.current.startX;
    if (Math.abs(dx) > 5) dragState.current.moved = true;
    el.scrollLeft = dragState.current.startScroll - dx;
  };

  const handlePointerUp = () => {
    dragState.current.active = false;
  };

  const maskImage =
    canScrollLeft && canScrollRight
      ? "linear-gradient(90deg, transparent 0%, #000 7%, #000 90%, transparent 100%)"
      : canScrollRight
        ? "linear-gradient(90deg, #000 0%, #000 88%, transparent 100%)"
        : canScrollLeft
          ? "linear-gradient(90deg, transparent 0%, #000 10%, #000 100%)"
          : "none";

  return (
    <div
      className={`relative w-full lg:hidden ${className}`}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Left transparent slide arrow (only when scrolled right) */}
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => slideBy(-1)}
          aria-label={t.prev}
          className="absolute left-1 top-1/2 z-30 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/75 text-white shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-transform active:scale-90"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      {/* Smooth horizontal slider (no nested backdrop-blur for 60fps mobile/TV scroll) */}
      <div
        ref={scrollerRef}
        dir="ltr"
        role="tablist"
        aria-label={t.allPlatforms}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        style={{
          WebkitMaskImage: maskImage,
          maskImage,
          WebkitOverflowScrolling: "touch",
        }}
        className="no-scrollbar row-scroller flex cursor-grab snap-x snap-proximity items-stretch gap-2.5 overflow-x-auto px-4 py-2 select-none active:cursor-grabbing md:justify-center"
      >
        {PLATFORMS.map((p) => {
          const active = activePlatform === p.key;
          const isPulsing = pulse?.key === p.key;
          const label = p.key === "all" ? t.allLabel.toUpperCase() : MOBILE_LABEL[p.key];
          const isMultiLine = label.includes("\n");
          return (
            <button
              key={p.key}
              ref={(node) => {
                itemRefs.current[p.key] = node;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={p.key === "all" ? t.allPlatforms : p.fullLabel}
              onClick={() => {
                if (dragState.current.moved) {
                  dragState.current.moved = false;
                  return;
                }
                setPulse({ key: p.key, token: Date.now() });
                onSelect(active && p.key !== "all" ? "all" : p.key);
              }}
              className={`group relative flex h-[76px] w-[54px] shrink-0 snap-center cursor-pointer flex-col items-center justify-start rounded-full border pt-[7px] transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out active:scale-[0.9] sm:h-[82px] sm:w-[58px] ${
                isSliding && !active ? "scale-[0.96] opacity-90" : ""
              } ${
                active
                  ? `${p.activeBorder} ${p.activeBg} -translate-y-[2px] scale-[1.04]`
                  : "border-white/[0.22] bg-[linear-gradient(165deg,rgba(40,40,48,0.72)_0%,rgba(20,20,26,0.78)_52%,rgba(10,10,14,0.88)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_14px_rgba(0,0,0,0.4)] hover:border-white/40"
              }`}
            >
              {/* Brand-colored expanding click ripple */}
              {isPulsing && (
                <span
                  key={`mrip-${pulse.token}`}
                  aria-hidden="true"
                  className={`platform-ripple pointer-events-none absolute inset-0 rounded-full ${p.rippleBg}`}
                />
              )}
              {/* Glossy glass light sweep on tap */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
              >
                {isPulsing && (
                  <span
                    key={`msh-${pulse.token}`}
                    className="platform-sheen absolute inset-y-0 -left-3 w-2/3 bg-gradient-to-r from-transparent via-white/60 to-transparent"
                  />
                )}
                <span className="absolute inset-x-[12px] top-[2px] h-[1px] rounded-full bg-gradient-to-r from-transparent via-white/50 to-transparent" />
              </span>
              <span
                key={isPulsing ? `mic-${pulse.token}` : undefined}
                className={`relative z-10 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full sm:h-[36px] sm:w-[36px] ${
                  isPulsing ? "platform-pop" : ""
                } ${p.iconBg} ${
                  p.key === "all"
                    ? "[&_svg]:h-[17px] [&_svg]:w-[17px]"
                    : p.key === "netflix"
                      ? "[&_svg]:h-[18px] [&_svg]:w-[18px]"
                      : p.key === "max"
                        ? "[&_svg]:h-[14px] [&_svg]:w-[28px]"
                        : p.key === "disney"
                          ? "[&_svg]:h-[18px] [&_svg]:w-[25px]"
                          : p.key === "prime"
                            ? "[&_svg]:h-[18px] [&_svg]:w-[25px]"
                            : p.key === "apple"
                              ? "[&_svg]:h-[17px] [&_svg]:w-[17px]"
                              : "[&_svg]:h-[16px] [&_svg]:w-[21px]"
                }`}
              >
                {p.icon}
              </span>
              <span
                className={`relative z-10 whitespace-pre-line text-center text-[0.57rem] font-semibold tracking-[0.01em] transition-colors ${
                  isMultiLine ? "mt-[5px] leading-[1.06]" : "mt-[7px] leading-[1.2]"
                } ${active ? p.activeTextClass : "text-zinc-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"}`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Right transparent slide arrow (signals more platforms are available) */}
      {canScrollRight && (
        <button
          type="button"
          onClick={() => slideBy(1)}
          aria-label={t.next}
          className="absolute right-1 top-1/2 z-30 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/75 text-white shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-transform active:scale-90"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
