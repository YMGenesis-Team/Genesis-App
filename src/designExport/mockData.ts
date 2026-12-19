import type {
  AccountStatus,
  AlbumDetails,
  AlbumSummary,
  ArtistProfile,
  ArtistRef,
  BootstrapInfo,
  ForYouFeed,
  LibraryIds,
  ListeningStats,
  PlaylistItem,
  SearchResult,
  StatDayBucket,
  StatHourBucket,
  StatsSyncStatus,
  TrackItem,
  TrackLyrics,
  UpdateState,
  WaveBatch,
  WaveStation,
  YnisonDevice,
  YnisonSnapshot,
} from "../api/tauriApi";
import type {
  AddonCatalogResponse,
  AddonHudInit,
  AddonListResponse,
  InstalledAddon,
} from "../addons/types";

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function makeCoverDataUri(
  c1: string,
  c2: string,
  c3: string,
  title: string,
  pattern: "rings" | "wave" | "grid" | "orb" | "diag" | "bars" = "orb",
): string {
  let shape = "";
  if (pattern === "rings") {
    shape = `
      <circle cx="150" cy="150" r="108" fill="none" stroke="${c3}" stroke-opacity="0.35" stroke-width="18"/>
      <circle cx="150" cy="150" r="68" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="4"/>
      <circle cx="150" cy="150" r="30" fill="${c3}" fill-opacity="0.4"/>`;
  } else if (pattern === "wave") {
    shape = `
      <path d="M-20 190 Q75 110 150 180 T320 160 L320 320 L-20 320 Z" fill="${c3}" fill-opacity="0.38"/>
      <path d="M-20 225 Q85 155 170 215 T320 205 L320 320 L-20 320 Z" fill="#ffffff" fill-opacity="0.14"/>`;
  } else if (pattern === "grid") {
    shape = `
      <g stroke="#ffffff" stroke-opacity="0.12" stroke-width="2">
        <line x1="60" y1="0" x2="60" y2="300"/><line x1="150" y1="0" x2="150" y2="300"/><line x1="240" y1="0" x2="240" y2="300"/>
        <line x1="0" y1="60" x2="300" y2="60"/><line x1="0" y1="150" x2="300" y2="150"/><line x1="0" y1="240" x2="300" y2="240"/>
      </g>
      <rect x="78" y="78" width="144" height="144" rx="28" fill="${c3}" fill-opacity="0.32" transform="rotate(14 150 150)"/>`;
  } else if (pattern === "diag") {
    shape = `
      <path d="M-40 240 L240 -40 L340 -40 L-40 340 Z" fill="${c3}" fill-opacity="0.35"/>
      <path d="M40 340 L340 40 L340 130 L130 340 Z" fill="#ffffff" fill-opacity="0.14"/>`;
  } else if (pattern === "bars") {
    shape = `
      <g fill="${c3}" fill-opacity="0.45">
        <rect x="52" y="138" width="22" height="90" rx="11"/>
        <rect x="92" y="88" width="22" height="140" rx="11"/>
        <rect x="132" y="56" width="22" height="172" rx="11"/>
        <rect x="172" y="102" width="22" height="126" rx="11"/>
        <rect x="212" y="128" width="22" height="100" rx="11"/>
      </g>`;
  } else {
    shape = `
      <circle cx="195" cy="95" r="92" fill="${c3}" fill-opacity="0.45"/>
      <circle cx="96" cy="215" r="76" fill="#ffffff" fill-opacity="0.13"/>`;
  }

  const safeLabel = title
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .slice(0, 14);

  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="300" height="300" fill="url(#g)"/>
      ${shape}
      <rect x="0" y="210" width="300" height="90" fill="#000000" fill-opacity="0.24"/>
      <text x="22" y="264" font-family="Manrope, sans-serif" font-size="22" font-weight="700" fill="#ffffff" fill-opacity="0.92">${safeLabel}</text>
    </svg>`,
  );
}

export function makeAvatarDataUri(c1: string, c2: string, initials: string): string {
  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
      <defs>
        <linearGradient id="a" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="200" height="200" rx="100" fill="url(#a)"/>
      <circle cx="150" cy="48" r="46" fill="#ffffff" fill-opacity="0.16"/>
      <text x="100" y="114" text-anchor="middle" font-family="Manrope, sans-serif" font-size="68" font-weight="700" fill="#ffffff">${initials}</text>
    </svg>`,
  );
}

export const COVERS = {
  midnight: makeCoverDataUri("#1e2b58", "#0c1226", "#6ea8fe", "НОЧНОЙ ЭФИР", "rings"),
  neon: makeCoverDataUri("#3a1b54", "#120c24", "#d977ff", "НЕОН 2049", "orb"),
  amber: makeCoverDataUri("#5a2f15", "#1c120d", "#f59e0b", "ЯНТАРЬ", "wave"),
  emerald: makeCoverDataUri("#123d35", "#091716", "#34d399", "ТИШИНА", "bars"),
  crimson: makeCoverDataUri("#5c1824", "#1b0c12", "#fb7185", "ПУЛЬС", "diag"),
  slate: makeCoverDataUri("#263449", "#101622", "#93c5fd", "ГОРИЗОНТ", "grid"),
  violet: makeCoverDataUri("#2d2268", "#100e26", "#a78bfa", "ОРБИТА", "rings"),
  ice: makeCoverDataUri("#183c54", "#0c1824", "#38bdf8", "СЕВЕР", "wave"),
};

export const AVATARS = {
  user: makeAvatarDataUri("#4f6af5", "#8b5cf6", "АГ"),
  artist1: makeAvatarDataUri("#3b5bdb", "#5c7cfa", "К"),
  artist2: makeAvatarDataUri("#9c36b5", "#e599f7", "МС"),
  artist3: makeAvatarDataUri("#0ca678", "#63e6be", "СН"),
  artist4: makeAvatarDataUri("#d9480f", "#ffa94d", "ВД"),
  artist5: makeAvatarDataUri("#c2255c", "#f783ac", "ТЧ"),
};

export function createMockBootstrap(platform: "windows" | "android"): BootstrapInfo {
  return {
    version: "1.18.0-alpha.1",
    platform,
    deviceId: platform === "android" ? "android-pixel-8-pro" : "win11-desktop-main",
    clientHeader: "YandexMusicGenesis/1.18.0-alpha.1",
    cacheDir: platform === "android" ? "/data/user/0/app.genesis/cache" : "C:\\Users\\ikuza\\AppData\\Local\\YandexMusicGenesis\\cache",
    themesDir: platform === "android" ? "/data/user/0/app.genesis/themes" : "C:\\Users\\ikuza\\AppData\\Local\\YandexMusicGenesis\\themes",
    streamProxyPort: 45127,
    authenticated: true,
  };
}

export const mockAccount: AccountStatus = {
  account: {
    uid: 42081933,
    login: "alex.genesis",
    displayName: "Алексей",
    fullName: "Алексей Громов",
    avatarUrl: AVATARS.user,
  },
  plus: {
    hasPlus: true,
  },
};

export const mockArtists: ArtistRef[] = [
  { id: "1001", name: "КИНОПЛЁНКА", coverUrl: AVATARS.artist1 },
  { id: "1002", name: "Мираж Света", coverUrl: AVATARS.artist2 },
  { id: "1003", name: "Северный Нот", coverUrl: AVATARS.artist3 },
  { id: "1004", name: "Вечерний Драйв", coverUrl: AVATARS.artist4 },
  { id: "1005", name: "Тихий Час", coverUrl: AVATARS.artist5 },
];

export const mockTracks: TrackItem[] = [
  {
    id: "tr-101",
    albumId: 2001,
    title: "Огни ночной трассы",
    artist: "КИНОПЛЁНКА",
    artists: [mockArtists[0]],
    album: "Ночной эфир",
    durationMs: 214000,
    coverUrl: COVERS.midnight,
    available: true,
    explicit: false,
    accentColor: "#6ea8fe",
  },
  {
    id: "tr-102",
    albumId: 2002,
    title: "Неоновый дождь",
    artist: "Мираж Света",
    artists: [mockArtists[1]],
    album: "Неон 2049",
    durationMs: 198000,
    coverUrl: COVERS.neon,
    available: true,
    explicit: true,
    accentColor: "#d977ff",
  },
  {
    id: "tr-103",
    albumId: 2003,
    title: "Тёплый октябрь",
    artist: "Вечерний Драйв",
    artists: [mockArtists[3]],
    album: "Янтарь",
    durationMs: 243000,
    coverUrl: COVERS.amber,
    available: true,
    explicit: false,
    accentColor: "#f59e0b",
  },
  {
    id: "tr-104",
    albumId: 2004,
    title: "Дыхание леса",
    artist: "Северный Нот",
    artists: [mockArtists[2]],
    album: "Тишина",
    durationMs: 267000,
    coverUrl: COVERS.emerald,
    available: true,
    explicit: false,
    accentColor: "#34d399",
  },
  {
    id: "tr-105",
    albumId: 2005,
    title: "Пульс города",
    artist: "Тихий Час",
    artists: [mockArtists[4]],
    album: "Пульс",
    durationMs: 185000,
    coverUrl: COVERS.crimson,
    available: true,
    explicit: false,
    accentColor: "#fb7185",
  },
  {
    id: "tr-106",
    albumId: 2006,
    title: "Дальний горизонт",
    artist: "КИНОПЛЁНКА, Северный Нот",
    artists: [mockArtists[0], mockArtists[2]],
    album: "Горизонт",
    durationMs: 229000,
    coverUrl: COVERS.slate,
    available: true,
    explicit: false,
    accentColor: "#93c5fd",
  },
  {
    id: "tr-107",
    albumId: 2001,
    title: "Спутники",
    artist: "КИНОПЛЁНКА",
    artists: [mockArtists[0]],
    album: "Ночной эфир",
    durationMs: 204000,
    coverUrl: COVERS.violet,
    available: true,
    explicit: false,
    accentColor: "#a78bfa",
  },
  {
    id: "tr-108",
    albumId: 2002,
    title: "Северное сияние",
    artist: "Северный Нот",
    artists: [mockArtists[2]],
    album: "Север",
    durationMs: 251000,
    coverUrl: COVERS.ice,
    available: true,
    explicit: false,
    accentColor: "#38bdf8",
  },
  {
    id: "tr-109",
    albumId: 2003,
    title: "Последний рейс",
    artist: "Вечерний Драйв",
    artists: [mockArtists[3]],
    album: "Янтарь",
    durationMs: 212000,
    coverUrl: COVERS.amber,
    available: true,
    explicit: false,
    accentColor: "#f59e0b",
  },
  {
    id: "tr-110",
    albumId: 2005,
    title: "Без фильтров",
    artist: "Тихий Час",
    artists: [mockArtists[4]],
    album: "Пульс",
    durationMs: 176000,
    coverUrl: COVERS.crimson,
    available: true,
    explicit: true,
    accentColor: "#fb7185",
  },
  {
    id: "tr-111",
    albumId: 2001,
    title: "Эхо на крышах",
    artist: "КИНОПЛЁНКА",
    artists: [mockArtists[0]],
    album: "Ночной эфир",
    durationMs: 238000,
    coverUrl: COVERS.midnight,
    available: true,
    explicit: false,
    accentColor: "#6ea8fe",
  },
  {
    id: "tr-112",
    albumId: 2004,
    title: "Хвойный ветер",
    artist: "Северный Нот",
    artists: [mockArtists[2]],
    album: "Тишина",
    durationMs: 282000,
    coverUrl: COVERS.emerald,
    available: true,
    explicit: false,
    accentColor: "#34d399",
  },
];

export const mockAlbums: AlbumSummary[] = [
  {
    id: 2001,
    title: "Ночной эфир",
    artist: "КИНОПЛЁНКА",
    artists: [mockArtists[0]],
    year: 2026,
    releaseDate: "2026-10-18",
    releaseType: "album",
    coverUrl: COVERS.midnight,
    trackCount: 10,
    recent: true,
  },
  {
    id: 2002,
    title: "Неон 2049",
    artist: "Мираж Света",
    artists: [mockArtists[1]],
    year: 2026,
    releaseDate: "2026-09-04",
    releaseType: "album",
    coverUrl: COVERS.neon,
    trackCount: 9,
    recent: true,
  },
  {
    id: 2003,
    title: "Янтарь",
    artist: "Вечерний Драйв",
    artists: [mockArtists[3]],
    year: 2025,
    releaseDate: "2025-11-12",
    releaseType: "album",
    coverUrl: COVERS.amber,
    trackCount: 8,
  },
  {
    id: 2004,
    title: "Тишина",
    artist: "Северный Нот",
    artists: [mockArtists[2]],
    year: 2025,
    releaseDate: "2025-06-21",
    releaseType: "album",
    coverUrl: COVERS.emerald,
    trackCount: 11,
  },
  {
    id: 2005,
    title: "Пульс",
    artist: "Тихий Час",
    artists: [mockArtists[4]],
    year: 2026,
    releaseDate: "2026-04-03",
    releaseType: "single",
    coverUrl: COVERS.crimson,
    trackCount: 3,
  },
  {
    id: 2006,
    title: "Горизонт",
    artist: "КИНОПЛЁНКА",
    artists: [mockArtists[0]],
    year: 2024,
    releaseDate: "2024-08-30",
    releaseType: "album",
    coverUrl: COVERS.slate,
    trackCount: 12,
  },
];

export const mockAlbumDetails: AlbumDetails = {
  id: 2001,
  title: "Ночной эфир",
  artist: "КИНОПЛЁНКА",
  artists: [mockArtists[0]],
  year: 2026,
  releaseDate: "2026-10-18",
  genre: "Электроника / Синтвейв",
  description: "Атмосферный альбом о ночных магистралях, радиоволнах и тишине большого города перед рассветом.",
  coverUrl: COVERS.midnight,
  tracks: mockTracks.slice(0, 8),
};

export const mockArtistProfile: ArtistProfile = {
  id: "1001",
  name: "КИНОПЛЁНКА",
  description: "Электронный проект из Санкт-Петербурга. Сочетание аналоговых синтезаторов, гитарного эмбиента и ночной лирики.",
  coverUrl: AVATARS.artist1,
  likesCount: 148200,
  lastMonthListeners: 892400,
  lastMonthListenersDelta: 48200,
  covers: [COVERS.midnight, COVERS.violet, COVERS.slate],
  lastReleaseIds: [2001],
  lastReleases: [mockAlbums[0]],
  upcomingAlbum: {
    id: 2099,
    title: "Рассвет на орбите",
    releaseType: "single",
    releaseDate: "2027-01-22",
    millisecondsUntilRelease: 2851200000,
    coverUrl: COVERS.ice,
    presaved: false,
    artists: [mockArtists[0]],
  },
  tracksTotal: 42,
  albumsTotal: 4,
  popularTracks: mockTracks.slice(0, 7),
  albums: [mockAlbums[0], mockAlbums[2], mockAlbums[3], mockAlbums[5]],
  singles: [mockAlbums[4], mockAlbums[1]],
  similarArtists: mockArtists.slice(1),
};

export const mockPlaylists: PlaylistItem[] = [
  {
    uid: 42081933,
    kind: 101,
    title: "Ночной код",
    description: "Электроника и фокус-биты для глубокой работы после полуночи.",
    trackCount: 48,
    likesCount: 124,
    coverUrl: COVERS.midnight,
  },
  {
    uid: 42081933,
    kind: 102,
    title: "Неоновая дорога",
    description: "Синтвейв и ретро-драйв для поездок по пустому шоссе.",
    trackCount: 34,
    likesCount: 89,
    coverUrl: COVERS.neon,
  },
  {
    uid: 42081933,
    kind: 103,
    title: "Тёплый фокус",
    description: "Спокойные инструменталы и мягкий грув на каждый день.",
    trackCount: 27,
    likesCount: 41,
    coverUrl: COVERS.amber,
  },
  {
    uid: 42081933,
    kind: 104,
    title: "Утренний воздух",
    description: "Лёгкий инди-поп и акустика для плавного старта дня.",
    trackCount: 52,
    likesCount: 215,
    coverUrl: COVERS.emerald,
  },
  {
    uid: 42081933,
    kind: 105,
    title: "Тяжёлый пульс",
    description: "Энергичный саундтрек для тренировок и скорости.",
    trackCount: 39,
    likesCount: 67,
    coverUrl: COVERS.crimson,
  },
  {
    uid: 42081933,
    kind: 106,
    title: "Архив 2026",
    description: "Главные находки и открытия уходящего года.",
    trackCount: 64,
    likesCount: 302,
    coverUrl: COVERS.slate,
  },
];

export const mockStations: WaveStation[] = [
  {
    id: "user:onyourwave",
    name: "Моя волна",
    category: "personal",
    subtitle: "Бесконечный поток под ваш вкус",
    iconUrl: COVERS.violet,
    bgColor: "#2d2268",
  },
  {
    id: "mood:calm",
    name: "Спокойное",
    category: "mood",
    subtitle: "Для отдыха и концентрации",
    iconUrl: COVERS.emerald,
    bgColor: "#123d35",
  },
  {
    id: "mood:energetic",
    name: "Бодрое",
    category: "mood",
    subtitle: "Заряд энергии на день",
    iconUrl: COVERS.crimson,
    bgColor: "#5c1824",
  },
  {
    id: "activity:coding",
    name: "Для работы",
    category: "activity",
    subtitle: "Ровный ритм без лишних слов",
    iconUrl: COVERS.slate,
    bgColor: "#263449",
  },
];

export const mockForYouFeed: ForYouFeed = {
  personalPlaylists: mockPlaylists.slice(0, 4),
  newReleases: mockAlbums,
  stations: mockStations,
  chartTracks: mockTracks.slice(0, 8),
  editorialPlaylists: mockPlaylists.slice(2, 6),
};

export const mockWaveBatch: WaveBatch = {
  batchId: "batch-design-1",
  radioSessionId: "session-design-1",
  stationId: "user:onyourwave",
  tracks: mockTracks,
};

export const mockSearchResult: SearchResult = {
  tracks: mockTracks.slice(0, 6),
  albums: mockAlbums.slice(0, 4),
  artists: mockArtists.slice(0, 4),
  playlists: mockPlaylists.slice(0, 4),
};

export const mockLibraryIds: LibraryIds = {
  dislikedTrackIds: ["tr-110"],
  likedArtistIds: ["1001", "1003"],
  dislikedArtistIds: [],
};

export const mockLyrics: TrackLyrics = {
  trackId: "tr-101",
  hasSync: true,
  hasWordSync: true,
  source: "Better Lyrics",
  providerId: "better_lyrics",
  writers: ["КИНОПЛЁНКА"],
  plainText:
    "Город гасит жёлтые огни\nМы летим по мокрому шоссе\nВ этой тишине только мы одни\nСлышим ритм на самой высоте",
  lines: [
    {
      timeSec: 12,
      endSec: 16,
      text: "Город гасит жёлтые огни",
      words: [
        { startSec: 12, endSec: 12.9, text: "Город" },
        { startSec: 13, endSec: 13.8, text: "гасит" },
        { startSec: 13.9, endSec: 14.9, text: "жёлтые" },
        { startSec: 15, endSec: 16, text: "огни" },
      ],
    },
    {
      timeSec: 16.5,
      endSec: 21,
      text: "Мы летим по мокрому шоссе",
      words: [
        { startSec: 16.5, endSec: 17.2, text: "Мы" },
        { startSec: 17.3, endSec: 18.2, text: "летим" },
        { startSec: 18.3, endSec: 18.8, text: "по" },
        { startSec: 18.9, endSec: 20, text: "мокрому" },
        { startSec: 20.1, endSec: 21, text: "шоссе" },
      ],
    },
    {
      timeSec: 21.5,
      endSec: 26,
      text: "В этой тишине только мы одни",
      words: [
        { startSec: 21.5, endSec: 22.1, text: "В" },
        { startSec: 22.2, endSec: 22.9, text: "этой" },
        { startSec: 23, endSec: 24.1, text: "тишине" },
        { startSec: 24.2, endSec: 25, text: "только" },
        { startSec: 25.1, endSec: 25.5, text: "мы" },
        { startSec: 25.6, endSec: 26, text: "одни" },
      ],
    },
    {
      timeSec: 26.5,
      endSec: 31,
      text: "Слышим ритм на самой высоте",
      words: [],
    },
    {
      timeSec: 31.5,
      endSec: 36,
      text: "Сквозь неоновый рассвет",
      words: [],
    },
    {
      timeSec: 36.5,
      endSec: 41,
      text: "Не осталось ни секунды сна",
      words: [],
    },
    {
      timeSec: 41.5,
      endSec: 46,
      text: "И в зеркалах дрожит ответ",
      words: [],
    },
    {
      timeSec: 46.5,
      endSec: 52,
      text: "Наша ночь ещё полна",
      words: [],
    },
  ],
};

export const mockYnisonDevices: YnisonDevice[] = [
  {
    deviceId: "win11-desktop-main",
    title: "Мой ПК (Windows)",
    deviceType: "DESKTOP",
    appName: "Yandex Music Genesis",
    isCurrent: true,
    isActive: true,
    canBePlayer: true,
    canBeRemoteController: true,
    volume: 0.72,
    isOffline: false,
  },
  {
    deviceId: "android-pixel-8-pro",
    title: "Pixel 8 Pro",
    deviceType: "MOBILE",
    appName: "Yandex Music Genesis",
    isCurrent: false,
    isActive: false,
    canBePlayer: true,
    canBeRemoteController: true,
    volume: 0.55,
    isOffline: false,
  },
  {
    deviceId: "station-midi-home",
    title: "Яндекс Станция Миди",
    deviceType: "SPEAKER",
    appName: "Yandex Station",
    isCurrent: false,
    isActive: false,
    canBePlayer: true,
    canBeRemoteController: false,
    volume: 0.4,
    isOffline: false,
  },
];

export const mockYnisonSnapshot: YnisonSnapshot = {
  connectionState: "connected",
  activeDeviceId: "win11-desktop-main",
  devices: mockYnisonDevices,
  playerState: {
    trackId: "tr-101",
    durationMs: 214000,
    progressMs: 24000,
    paused: false,
    playbackSpeed: 1,
    entityId: "user:onyourwave",
    entityType: "RADIO",
    currentIndex: 0,
    trackIds: mockTracks.map((t) => t.id),
    repeatMode: "NONE",
    timestampMs: Date.now(),
    fromDeviceId: "win11-desktop-main",
  },
  lastError: null,
};

function buildDailyActivity(days: number): StatDayBucket[] {
  const out: StatDayBucket[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const wave = Math.sin(i * 0.55) * 0.5 + 0.5;
    const plays = Math.round(6 + wave * 34 + (i % 5) * 3);
    out.push({ dayKey: key, plays, seconds: plays * 210 });
  }
  return out;
}

const hourlyActivity: StatHourBucket[] = Array.from({ length: 24 }, (_, hour) => {
  const curve =
    hour >= 9 && hour <= 23
      ? Math.round(1200 + Math.sin(((hour - 9) / 14) * Math.PI) * 5400)
      : 320 + hour * 60;
  return { hour, seconds: curve };
});

export const mockStats: ListeningStats = {
  totalSeconds: 184320,
  previousSeconds: 152400,
  totalPlays: 864,
  previousPlays: 710,
  uniqueTracks: 218,
  uniqueArtists: 64,
  uniqueAlbums: 41,
  streakDays: 19,
  bestStreakDays: 31,
  activeDays: 27,
  topTracks: mockTracks.slice(0, 6).map((t, i) => ({
    trackId: t.id,
    title: t.title,
    artist: t.artist,
    coverUrl: t.coverUrl,
    plays: 64 - i * 8,
    seconds: (64 - i * 8) * Math.round(t.durationMs / 1000),
  })),
  topArtists: mockArtists.map((a, i) => ({
    artist: a.name,
    coverUrl: a.coverUrl,
    plays: 190 - i * 28,
    seconds: (190 - i * 28) * 218,
  })),
  topAlbums: mockAlbums.slice(0, 5).map((al, i) => ({
    album: al.title,
    artist: al.artist,
    coverUrl: al.coverUrl,
    plays: 120 - i * 18,
    seconds: (120 - i * 18) * 212,
  })),
  dailyActivity: buildDailyActivity(30),
  hourlyActivity,
  heatmapActivity: buildDailyActivity(84),
  recentPlays: mockTracks.slice(0, 8).map((t, i) => ({
    trackId: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    coverUrl: t.coverUrl,
    playedSec: Math.round(t.durationMs / 1000),
    playedAt: Math.floor(Date.now() / 1000) - i * 420,
  })),
};

export const mockStatsSyncStatus: StatsSyncStatus = {
  deviceId: "win11-desktop-main",
  deviceName: "Мой ПК (Windows)",
  platform: "windows",
  localAddr: "192.168.1.42",
  localPort: 45190,
  accountLinked: true,
  lastSyncAt: Math.floor(Date.now() / 1000) - 900,
  discoveredPeers: [
    {
      deviceId: "android-pixel-8-pro",
      deviceName: "Pixel 8 Pro",
      platform: "android",
      address: "192.168.1.87:45190",
      lastSeenAt: Math.floor(Date.now() / 1000) - 20,
    },
  ],
  syncedPeers: [
    {
      peerDeviceId: "android-pixel-8-pro",
      peerName: "Pixel 8 Pro",
      peerPlatform: "android",
      lastAddr: "192.168.1.87:45190",
      lastSyncAt: Math.floor(Date.now() / 1000) - 900,
      lastSentLocalId: 864,
      lastReceivedRemoteId: 412,
      totalSyncedIn: 148,
      totalSyncedOut: 294,
    },
  ],
};

export const mockLocalLibrary: [string[], TrackItem[]] = [
  ["D:\\Music\\FLAC Archive", "D:\\Music\\Vinyl Rips"],
  [
    {
      id: "local-1",
      albumId: null,
      title: "Nocturne (Master)",
      artist: "КИНОПЛЁНКА",
      album: "Live Session",
      durationMs: 254000,
      coverUrl: COVERS.midnight,
      available: true,
      accentColor: "#6ea8fe",
    },
    {
      id: "local-2",
      albumId: null,
      title: "Horizon Drift",
      artist: "Северный Нот",
      album: "Vinyl Edit",
      durationMs: 219000,
      coverUrl: COVERS.emerald,
      available: true,
      accentColor: "#34d399",
    },
    {
      id: "local-3",
      albumId: null,
      title: "Amber Tape 04",
      artist: "Вечерний Драйв",
      album: "Demos",
      durationMs: 189000,
      coverUrl: COVERS.amber,
      available: true,
      accentColor: "#f59e0b",
    },
  ],
];

export const mockInstalledAddons: InstalledAddon[] = [
  {
    id: "genesis-visualizer-pro",
    folderName: "genesis-visualizer-pro",
    valid: true,
    compatible: true,
    enabled: true,
    approvedPermissions: ["player.read", "audio.visualizer", "ui.slots"],
    approvedNetworkDomains: [],
    needsPermissionApproval: false,
    installedAt: Date.now() - 86400000 * 6,
    iconDataUrl: COVERS.neon,
    manifest: {
      id: "genesis-visualizer-pro",
      name: "Визуализатор Pro",
      version: "1.4.2",
      apiVersion: 1,
      platform: "both",
      main: "index.js",
      description: "Расширенный аудио-спектроанализатор и неоновая волна для плеера.",
      author: "Genesis Community",
      permissions: ["player.read", "audio.visualizer", "ui.slots"],
      networkDomains: [],
      styles: [],
      settingsSchema: [
        {
          key: "barCount",
          type: "range",
          label: "Количество полос",
          default: 48,
          min: 16,
          max: 96,
          step: 4,
        },
        {
          key: "glow",
          type: "toggle",
          label: "Свечение пиков",
          default: true,
        },
      ],
    },
  },
  {
    id: "discord-lyrics-bridge",
    folderName: "discord-lyrics-bridge",
    valid: true,
    compatible: true,
    enabled: true,
    approvedPermissions: ["player.read", "lyrics.read", "storage"],
    approvedNetworkDomains: [],
    needsPermissionApproval: false,
    installedAt: Date.now() - 86400000 * 14,
    iconDataUrl: COVERS.slate,
    manifest: {
      id: "discord-lyrics-bridge",
      name: "Строки в статусе",
      version: "0.9.1",
      apiVersion: 1,
      platform: "windows",
      main: "index.js",
      description: "Показывает текущую строку песни в статус-панели и виджетах.",
      author: "ikuza",
      permissions: ["player.read", "lyrics.read", "storage"],
      networkDomains: [],
      styles: [],
      settingsSchema: [],
    },
  },
];

export const mockAddonListResponse: AddonListResponse = {
  addons: mockInstalledAddons,
  addonsDir: "C:\\Users\\ikuza\\AppData\\Local\\YandexMusicGenesis\\addons",
  globalEnabled: true,
  devMode: true,
  officialRegistryUrl:
    "https://raw.githubusercontent.com/ikuza/genesis-addons/main/catalog.json",
  customRegistries: [],
};

export const mockAddonCatalog: AddonCatalogResponse = {
  fetchedAt: Date.now(),
  registries: [
    {
      url: "https://raw.githubusercontent.com/ikuza/genesis-addons/main/catalog.json",
      name: "Официальный каталог Genesis",
      ok: true,
      addonCount: 2,
    },
  ],
  addons: [
    {
      id: "genesis-visualizer-pro",
      name: "Визуализатор Pro",
      version: "1.4.2",
      description: "Спектроанализатор и шейдерные эффекты под бит.",
      author: "Genesis Community",
      platform: "both",
      tags: ["visual", "audio"],
      permissions: ["player.read", "audio.visualizer"],
      networkDomains: [],
      downloadUrl: "https://example.com/visualizer.gaddon",
      iconUrl: COVERS.neon,
      registryName: "Официальный каталог Genesis",
      registryUrl:
        "https://raw.githubusercontent.com/ikuza/genesis-addons/main/catalog.json",
      compatible: true,
    },
    {
      id: "sleep-fade-plus",
      name: "Таймер сна+",
      version: "1.1.0",
      description: "Мягкое затухание звука с расписанием по дням недели.",
      author: "AudioLab",
      platform: "both",
      tags: ["utility", "sleep"],
      permissions: ["player.control", "storage"],
      networkDomains: [],
      downloadUrl: "https://example.com/sleep-fade.gaddon",
      iconUrl: COVERS.emerald,
      registryName: "Официальный каталог Genesis",
      registryUrl:
        "https://raw.githubusercontent.com/ikuza/genesis-addons/main/catalog.json",
      compatible: true,
    },
  ],
};

export const mockAddonHudInit: AddonHudInit = {
  addonId: "genesis-visualizer-pro",
  hudId: "design-hud-1",
  label: "Визуализатор Pro",
  token: "design-export-token",
  interactive: true,
  srcdoc: `<!doctype html><html><body style="margin:0;background:rgba(16,18,28,0.92);color:#eef0f8;font-family:Manrope,system-ui,sans-serif;display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:16px;border:1px solid rgba(255,255,255,0.12)">
    <div style="width:42px;height:42px;border-radius:10px;background:linear-gradient(135deg,#3a1b54,#d977ff);flex-shrink:0"></div>
    <div style="flex:1;min-width:0">
      <div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Визуализатор Pro</div>
      <div style="font-size:11px;opacity:0.7">Огни ночной трассы · FLAC 96 kHz</div>
    </div>
    <div style="font-size:11px;font-weight:600;color:#6ea8fe">−1.2 dB</div>
  </body></html>`,
};

export const mockUpdateState: UpdateState = {
  status: "available",
  currentVersion: "1.18.0-alpha.1",
  latestVersion: "1.18.0-alpha.2",
  releaseNotes:
    "# v1.18.0-alpha.1\n\n## 2026-12-20 — Обновление дизайна и производительности\n\n### Добавлено\n- Экспорт всех экранов приложения в Penpot (Desktop и Mobile).\n- Улучшена плавность «Моей волны» и переходов между треками.\n\n### Исправлено\n- Стабилизирована синхронизация очереди через Ynison.\n- Уточнены отступы и контрастность в тёмной теме Obsidian.",
  currentReleaseNotes:
    "# v1.18.0-alpha.1\n\n## 2026-12-20 — Обновление дизайна и производительности\n\n### Добавлено\n- Новый экспорт экранов в Penpot.\n- Обновлённый визуализатор волны и компактные карточки статистики.\n\n### Исправлено\n- Плавная перемотка и отображение текстов песен в режиме фокусировки.",
  releaseUrl: "https://github.com/ikuza/YandexMusicGenesis/releases",
  downloadProgress: 0,
  error: null,
  autoUpdateEnabled: true,
  channel: "alpha",
};
