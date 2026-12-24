import { useCallback, useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  Check,
  CircleNotch,
  MagnifyingGlass,
  X,
} from "../../icons";
import {
  tauriApi,
  type GeniusAlbumDetails,
  type GeniusArtistDetails,
  type GeniusSearchHit,
  type GeniusSearchResult,
  type GeniusSongDetails,
} from "../../api/tauriApi";
import { BottomSheet } from "../../components/BottomSheet";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import {
  formatGeniusCount,
  getGeniusRelationshipLabel,
} from "../../utils/geniusUtils";
import { GeniusBadge } from "./GeniusBadge";

export function GeniusEntityModal() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language?.startsWith("en") ? "en" : "ru";
  const isMobile = useIsMobile();

  const {
    geniusModal,
    geniusApiToken,
    closeGeniusModal,
    openGeniusModal,
    setGeniusTrackBinding,
  } = useAppStore(
    useShallow((s) => ({
      geniusModal: s.geniusModal,
      geniusApiToken: s.geniusApiToken,
      closeGeniusModal: s.closeGeniusModal,
      openGeniusModal: s.openGeniusModal,
      setGeniusTrackBinding: s.setGeniusTrackBinding,
    })),
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [songData, setSongData] = useState<GeniusSongDetails | null>(null);
  const [artistData, setArtistData] = useState<GeniusArtistDetails | null>(null);
  const [albumData, setAlbumData] = useState<GeniusAlbumDetails | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchResult, setSearchResult] = useState<GeniusSearchResult | null>(null);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      if (!geniusModal) return;
      setLoading(true);
      setError(null);
      setSongData(null);
      setArtistData(null);
      setAlbumData(null);
      const token = geniusApiToken || null;
      try {
        if (geniusModal.kind === "artist") {
          const data = geniusModal.geniusId
            ? await tauriApi.geniusGetArtist({
                artistId: geniusModal.geniusId,
                forceRefresh,
                apiToken: token,
              })
            : await tauriApi.geniusResolveArtist({
                name: geniusModal.name,
                forceRefresh,
                apiToken: token,
              });
          setArtistData(data);
        } else if (geniusModal.kind === "album") {
          const data = geniusModal.geniusId
            ? await tauriApi.geniusGetAlbum({
                albumId: geniusModal.geniusId,
                forceRefresh,
              })
            : await tauriApi.geniusResolveAlbum({
                title: geniusModal.title,
                artist: geniusModal.artist,
                forceRefresh,
                apiToken: token,
              });
          setAlbumData(data);
        } else {
          const data = geniusModal.geniusId
            ? await tauriApi.geniusGetSong({
                songId: geniusModal.geniusId,
                forceRefresh,
                includeLyrics: false,
                apiToken: token,
              })
            : await tauriApi.geniusResolveTrack({
                title: geniusModal.title,
                artist: geniusModal.artist,
                album: geniusModal.album,
                forceRefresh,
                includeLyrics: false,
                apiToken: token,
              });
          setSongData(data);
          if (geniusModal.trackId) {
            setGeniusTrackBinding(geniusModal.trackId, {
              songId: data.id,
              url: data.url,
              title: data.title,
              artist: data.artist,
            });
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [geniusModal, geniusApiToken, setGeniusTrackBinding],
  );

  useEffect(() => {
    if (!geniusModal) return;
    setSearchOpen(false);
    setSearchResult(null);
    if (geniusModal.kind === "artist") {
      setSearchQuery(geniusModal.name);
    } else if (geniusModal.kind === "album") {
      setSearchQuery(`${geniusModal.artist} ${geniusModal.title}`.trim());
    } else {
      setSearchQuery(`${geniusModal.artist} ${geniusModal.title}`.trim());
    }
    void loadData(false);
  }, [geniusModal, loadData]);

  useEffect(() => {
    if (!geniusModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeGeniusModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [geniusModal, closeGeniusModal]);

  if (!geniusModal) return null;

  async function runManualSearch() {
    const q = searchQuery.trim();
    if (!q) return;
    setSearchBusy(true);
    try {
      const res = await tauriApi.geniusSearch({
        query: q,
        apiToken: geniusApiToken || null,
      });
      setSearchResult(res);
    } catch {
      setSearchResult({ songs: [], artists: [], albums: [] });
    } finally {
      setSearchBusy(false);
    }
  }

  function selectHit(hit: GeniusSearchHit) {
    if (!geniusModal) return;
    setSearchOpen(false);
    if (hit.kind === "artist") {
      openGeniusModal({ kind: "artist", name: hit.title, geniusId: hit.id });
    } else if (hit.kind === "album") {
      openGeniusModal({
        kind: "album",
        title: hit.title,
        artist: hit.subtitle,
        geniusId: hit.id,
      });
    } else {
      openGeniusModal({
        kind: "track",
        trackId: geniusModal.kind === "track" ? geniusModal.trackId : undefined,
        title: hit.title,
        artist: hit.subtitle,
        geniusId: hit.id,
      });
    }
  }

  const activeUrl = songData?.url || artistData?.url || albumData?.url || "";
  const modalTitle =
    geniusModal.kind === "artist"
      ? artistData?.name || geniusModal.name
      : geniusModal.kind === "album"
        ? albumData?.name || geniusModal.title
        : songData?.title || geniusModal.title;

  const searchHits: GeniusSearchHit[] = searchResult
    ? geniusModal.kind === "artist"
      ? [...searchResult.artists, ...searchResult.songs]
      : geniusModal.kind === "album"
        ? [...searchResult.albums, ...searchResult.songs]
        : [...searchResult.songs, ...searchResult.albums, ...searchResult.artists]
    : [];

  const body = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSearchOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <MagnifyingGlass size={13} />
          {t("genius.manual_search", { defaultValue: "Найти вручную" })}
        </button>
        <button
          type="button"
          onClick={() => void loadData(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/10 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <ArrowClockwise size={13} />
          {t("genius.refresh", { defaultValue: "Обновить" })}
        </button>
        {activeUrl && (
          <button
            type="button"
            onClick={() => void openUrl(activeUrl)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[#F5E663] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#f7ea7c] transition-colors cursor-pointer"
          >
            {t("genius.open_on_genius", { defaultValue: "Открыть на Genius" })} ↗
          </button>
        )}
      </div>

      {searchOpen && (
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 space-y-2.5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runManualSearch();
            }}
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("genius.search_placeholder", {
                defaultValue: "Поиск на Genius...",
              })}
              className="flex-1 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-sm text-white placeholder:text-muted outline-none focus:border-[#F5E663]/60"
            />
            <button
              type="submit"
              disabled={searchBusy}
              className="rounded-lg bg-[#F5E663]/20 border border-[#F5E663]/40 px-3 py-1.5 text-xs font-semibold text-[#F5E663] hover:bg-[#F5E663]/30 disabled:opacity-50 cursor-pointer"
            >
              {searchBusy ? "..." : t("genius.search_btn", { defaultValue: "Найти" })}
            </button>
          </form>
          {searchResult && (
            <div className="max-h-56 overflow-y-auto space-y-1">
              {searchHits.length === 0 ? (
                <div className="py-3 text-center text-xs text-muted">
                  {t("genius.nothing_found", { defaultValue: "Ничего не найдено" })}
                </div>
              ) : (
                searchHits.slice(0, 12).map((hit) => (
                  <button
                    key={`${hit.kind}-${hit.id}`}
                    type="button"
                    onClick={() => selectHit(hit)}
                    className="w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {hit.imageUrl ? (
                      <img
                        src={hit.imageUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-md object-cover bg-white/5"
                      />
                    ) : (
                      <div className="h-9 w-9 shrink-0 rounded-md bg-white/10" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-white flex items-center gap-1.5">
                        <span className="truncate">{hit.title}</span>
                        {hit.verified && <Check size={12} className="text-emerald-400 shrink-0" />}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {hit.subtitle}
                        {hit.pageviews ? ` · ${formatGeniusCount(hit.pageviews)}` : ""}
                      </div>
                    </div>
                    <span className="text-[10px] uppercase tracking-wider text-muted shrink-0">
                      {hit.kind}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center py-12 text-muted gap-2">
          <CircleNotch size={24} className="animate-spin text-[#F5E663]" />
          <span className="text-xs">
            {t("genius.loading", { defaultValue: "Загружаем данные с Genius..." })}
          </span>
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <p className="font-medium">
            {t("genius.load_error", { defaultValue: "Не удалось загрузить данные с Genius" })}
          </p>
          <p className="mt-1 text-xs opacity-80">{error}</p>
        </div>
      )}

      {!loading && artistData && (
        <div className="space-y-5">
          <div className="flex items-start gap-4">
            {artistData.imageUrl && (
              <img
                src={artistData.imageUrl}
                alt={artistData.name}
                className="h-24 w-24 shrink-0 rounded-full object-cover border border-white/10"
              />
            )}
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-white">{artistData.name}</h2>
                {artistData.isVerified && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                    <Check size={12} weight="bold" />
                    Verified
                  </span>
                )}
              </div>
              {artistData.alternateNames.length > 0 && (
                <p className="text-xs text-muted">
                  AKA: {artistData.alternateNames.join(", ")}
                </p>
              )}
              <div className="flex flex-wrap gap-2 text-xs">
                {artistData.iq !== null && artistData.iq !== undefined && (
                  <span className="rounded-full bg-[#F5E663]/15 border border-[#F5E663]/30 px-2.5 py-0.5 text-[#F5E663] font-medium">
                    {formatGeniusCount(artistData.iq)} IQ
                  </span>
                )}
                {artistData.followersCount ? (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-white/85">
                    {formatGeniusCount(artistData.followersCount)}{" "}
                    {t("genius.followers", { defaultValue: "подписчиков" })}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {artistData.instagramName && (
                  <button
                    type="button"
                    onClick={() =>
                      void openUrl(`https://instagram.com/${artistData.instagramName}`)
                    }
                    className="rounded-full bg-white/5 hover:bg-white/15 px-2.5 py-1 text-xs text-white/80 cursor-pointer"
                  >
                    Instagram @{artistData.instagramName} ↗
                  </button>
                )}
                {artistData.twitterName && (
                  <button
                    type="button"
                    onClick={() =>
                      void openUrl(`https://x.com/${artistData.twitterName}`)
                    }
                    className="rounded-full bg-white/5 hover:bg-white/15 px-2.5 py-1 text-xs text-white/80 cursor-pointer"
                  >
                    X @{artistData.twitterName} ↗
                  </button>
                )}
                {artistData.facebookName && (
                  <button
                    type="button"
                    onClick={() =>
                      void openUrl(`https://facebook.com/${artistData.facebookName}`)
                    }
                    className="rounded-full bg-white/5 hover:bg-white/15 px-2.5 py-1 text-xs text-white/80 cursor-pointer"
                  >
                    Facebook ↗
                  </button>
                )}
              </div>
            </div>
          </div>

          {artistData.description && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.about", { defaultValue: "Описание" })}
              </h4>
              <p className="text-sm leading-relaxed text-white/85 whitespace-pre-wrap">
                {artistData.description}
              </p>
            </div>
          )}

          {artistData.topSongs.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.top_songs", { defaultValue: "Популярные треки на Genius" })}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {artistData.topSongs.map((song) => (
                  <button
                    key={song.id}
                    type="button"
                    onClick={() =>
                      openGeniusModal({
                        kind: "track",
                        title: song.title,
                        artist: artistData.name,
                        geniusId: song.id,
                      })
                    }
                    className="flex items-center gap-2.5 rounded-lg p-2 text-left bg-white/[0.03] hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {song.coverUrl && (
                      <img
                        src={song.coverUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-white">
                        {song.title}
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {[
                          song.releaseDate,
                          song.pageviews
                            ? `${formatGeniusCount(song.pageviews)} ${t("genius.views", { defaultValue: "просм." })}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && albumData && (
        <div className="space-y-5">
          <div className="flex items-start gap-4">
            {albumData.coverUrl && (
              <img
                src={albumData.coverUrl}
                alt={albumData.name}
                className="h-24 w-24 shrink-0 rounded-xl object-cover border border-white/10"
              />
            )}
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-xl font-bold text-white">{albumData.name}</h2>
              {albumData.artist && (
                <button
                  type="button"
                  onClick={() =>
                    openGeniusModal({
                      kind: "artist",
                      name: albumData.artist,
                      geniusId: albumData.artistId ?? undefined,
                    })
                  }
                  className="text-sm text-[#F5E663] hover:underline cursor-pointer"
                >
                  {albumData.artist}
                </button>
              )}
              <div className="flex flex-wrap gap-2 text-xs text-muted pt-1">
                {albumData.releaseDate && (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-white/80">
                    {albumData.releaseDate}
                  </span>
                )}
                {albumData.songPageviews ? (
                  <span className="rounded-full bg-[#F5E663]/15 border border-[#F5E663]/30 px-2.5 py-0.5 text-[#F5E663]">
                    {formatGeniusCount(albumData.songPageviews)}{" "}
                    {t("genius.views", { defaultValue: "просм." })}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {albumData.description && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.about", { defaultValue: "Описание" })}
              </h4>
              <p className="text-sm leading-relaxed text-white/85 whitespace-pre-wrap">
                {albumData.description}
              </p>
            </div>
          )}

          {albumData.tracks.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.tracklist", { defaultValue: "Треклист на Genius" })}
              </h4>
              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                {albumData.tracks.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() =>
                      openGeniusModal({
                        kind: "track",
                        title: tr.title,
                        artist: tr.artist,
                        geniusId: tr.id,
                      })
                    }
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <span className="w-6 text-right text-xs text-muted tabular-nums">
                      {tr.number ?? "—"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-white">
                        {tr.title}
                      </div>
                      <div className="truncate text-[11px] text-muted">{tr.artist}</div>
                    </div>
                    {tr.pageviews ? (
                      <span className="text-xs text-muted tabular-nums shrink-0">
                        {formatGeniusCount(tr.pageviews)}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && songData && (
        <div className="space-y-5">
          <div className="flex items-start gap-4">
            {songData.coverUrl && (
              <img
                src={songData.coverUrl}
                alt={songData.title}
                className="h-24 w-24 shrink-0 rounded-xl object-cover border border-white/10"
              />
            )}
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-xl font-bold text-white">{songData.title}</h2>
              {songData.artist && (
                <button
                  type="button"
                  onClick={() =>
                    openGeniusModal({
                      kind: "artist",
                      name: songData.artist,
                      geniusId: songData.artistId ?? undefined,
                    })
                  }
                  className="text-sm text-[#F5E663] hover:underline cursor-pointer"
                >
                  {songData.artist}
                </button>
              )}
              {songData.albumName && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      openGeniusModal({
                        kind: "album",
                        title: songData.albumName ?? "",
                        artist: songData.artist,
                        geniusId: songData.albumId ?? undefined,
                      })
                    }
                    className="text-xs text-muted hover:text-white hover:underline cursor-pointer"
                  >
                    {songData.albumName}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
                {songData.releaseDate && (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-white/85">
                    {songData.releaseDate}
                  </span>
                )}
                {songData.pageviews ? (
                  <span className="rounded-full bg-[#F5E663]/15 border border-[#F5E663]/30 px-2.5 py-0.5 text-[#F5E663]">
                    {formatGeniusCount(songData.pageviews)}{" "}
                    {t("genius.views", { defaultValue: "просм." })}
                  </span>
                ) : null}
                {songData.contributorsCount > 0 && (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-white/80">
                    {songData.contributorsCount}{" "}
                    {t("genius.contributors", { defaultValue: "авторов" })}
                  </span>
                )}
                {songData.verifiedAnnotationsCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-emerald-300">
                    <Check size={11} weight="bold" />
                    {songData.verifiedAnnotationsCount}
                  </span>
                )}
              </div>
            </div>
          </div>

          {songData.description && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.about_track", { defaultValue: "О треке" })}
              </h4>
              <p className="text-sm leading-relaxed text-white/85 whitespace-pre-wrap">
                {songData.description}
              </p>
            </div>
          )}

          {(songData.producers.length > 0 ||
            songData.writers.length > 0 ||
            songData.featuredArtists.length > 0 ||
            songData.recordingLocation ||
            songData.customPerformances.length > 0) && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.credits", { defaultValue: "Кредиты" })}
              </h4>
              <div className="space-y-1.5 text-sm">
                {songData.producers.length > 0 && (
                  <div>
                    <span className="text-muted">
                      {t("genius.producers", { defaultValue: "Продюсеры" })}:{" "}
                    </span>
                    <span className="text-white/90">{songData.producers.join(", ")}</span>
                  </div>
                )}
                {songData.writers.length > 0 && (
                  <div>
                    <span className="text-muted">
                      {t("genius.writers", { defaultValue: "Авторы текста" })}:{" "}
                    </span>
                    <span className="text-white/90">{songData.writers.join(", ")}</span>
                  </div>
                )}
                {songData.featuredArtists.length > 0 && (
                  <div>
                    <span className="text-muted">
                      {t("genius.featured", { defaultValue: "При участии" })}:{" "}
                    </span>
                    <span className="text-white/90">
                      {songData.featuredArtists.join(", ")}
                    </span>
                  </div>
                )}
                {songData.recordingLocation && (
                  <div>
                    <span className="text-muted">
                      {t("genius.recorded_at", { defaultValue: "Место записи" })}:{" "}
                    </span>
                    <span className="text-white/90">{songData.recordingLocation}</span>
                  </div>
                )}
                {songData.customPerformances.slice(0, 8).map((g) => (
                  <div key={g.label}>
                    <span className="text-muted">{g.label}: </span>
                    <span className="text-white/90">{g.artists.join(", ")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {songData.relationships.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("genius.relationships", {
                  defaultValue: "Сэмплы, каверы и ремиксы",
                })}
              </h4>
              <div className="space-y-3">
                {songData.relationships.map((rel) => (
                  <div key={rel.relType} className="space-y-1.5">
                    <div className="text-xs font-medium text-white/70">
                      {getGeniusRelationshipLabel(rel.relType, locale)}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {rel.songs.map((rs) => (
                        <button
                          key={rs.id}
                          type="button"
                          onClick={() =>
                            openGeniusModal({
                              kind: "track",
                              title: rs.title,
                              artist: rs.artist,
                              geniusId: rs.id,
                            })
                          }
                          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 px-2.5 py-1.5 text-xs text-white transition-colors cursor-pointer"
                        >
                          {rs.coverUrl && (
                            <img
                              src={rs.coverUrl}
                              alt=""
                              className="h-5 w-5 rounded object-cover"
                            />
                          )}
                          <span className="truncate max-w-[200px]">
                            {rs.title} — <span className="text-muted">{rs.artist}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {songData.media.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {songData.media.map((m, idx) => (
                <button
                  key={`${m.provider}-${idx}`}
                  type="button"
                  onClick={() => void openUrl(m.url)}
                  className="rounded-full border border-white/15 bg-white/5 hover:bg-white/15 px-3 py-1 text-xs capitalize text-white/85 transition-colors cursor-pointer"
                >
                  {m.provider} ↗
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet open={true} onClose={closeGeniusModal}>
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-1">
          <div className="flex items-center gap-2 min-w-0">
            <GeniusBadge compact />
            <h3 className="text-sm font-semibold text-white truncate">{modalTitle}</h3>
          </div>
          <button
            type="button"
            onClick={closeGeniusModal}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="rounded-lg p-1.5 text-muted hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-4 pb-6 pt-1 max-h-[80vh] overflow-y-auto">{body}</div>
      </BottomSheet>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={closeGeniusModal}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#121216]/95 shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <GeniusBadge />
            <h3 className="text-sm font-semibold text-white truncate">{modalTitle}</h3>
          </div>
          <button
            type="button"
            onClick={closeGeniusModal}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="rounded-lg p-1.5 text-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{body}</div>
      </div>
    </div>
  );
}
