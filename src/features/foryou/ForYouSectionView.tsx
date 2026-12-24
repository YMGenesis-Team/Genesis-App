import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Play, StationIcon } from "../../icons";
import { isTauriRuntime, tauriApi, type AlbumSummary } from "../../api/tauriApi";
import { WaveIcon } from "../../components/GenesisIcons";
import { useAppStore, type ForYouSectionId } from "../../store/appStore";
import { ALBUM_GRID, AlbumCard, PlaylistCard } from "../common/Cards";
import { PageHeader } from "../common/Section";
import { TrackList } from "../tracks/TrackList";
import { useTranslation } from "react-i18next";

const STATION_FILTERS = [
  { id: "all", labelKey: "foryou.vse" },
  { id: "genre", labelKey: "foryou.po_zhanru" },
  { id: "mood", labelKey: "foryou.pod_nastroenie" },
  { id: "activity", labelKey: "foryou.pod_zanyatie" },
  { id: "epoch", labelKey: "foryou.po_epokhe" },
  { id: "language", labelKey: "foryou.po_yazyku" },
] as const;

const TITLE_KEYS: Record<ForYouSectionId, string> = {
  personal: "foryou.nastroili_dlya_vas",
  newReleases: "foryou.novye_relizy",
  chart: "foryou.trendy_chart",
  stations: "foryou.bolshe_otkrytiy",
  editorial: "foryou.podborki_i_zhanry",
};

export function ForYouSectionView({ section }: { section: ForYouSectionId }) {
  const { t } = useTranslation();
  const { forYouFeed, forYouLoading, loadForYouFeed, startStationWave } =
    useAppStore(
      useShallow((s) => ({
        forYouFeed: s.forYouFeed,
        forYouLoading: s.forYouLoading,
        loadForYouFeed: s.loadForYouFeed,
        startStationWave: s.startStationWave,
      })),
    );
  const [stationFilter, setStationFilter] = useState<string>("all");

  useEffect(() => {
    void loadForYouFeed();
  }, [loadForYouFeed]);

  const stations = useMemo(() => {
    const list = forYouFeed?.stations ?? [];
    if (stationFilter === "all") return list;
    return list.filter((s) => s.category === stationFilter);
  }, [forYouFeed?.stations, stationFilter]);

  const count =
    section === "personal"
      ? (forYouFeed?.personalPlaylists.length ?? 0)
      : section === "newReleases"
        ? (forYouFeed?.newReleases.length ?? 0)
        : section === "chart"
          ? (forYouFeed?.chartTracks.length ?? 0)
          : section === "stations"
            ? stations.length
            : (forYouFeed?.editorialPlaylists.length ?? 0);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <PageHeader
        eyebrow={t("foryou.dlya_vas")}
        title={t(TITLE_KEYS[section])}
        meta={forYouLoading && !forYouFeed ? t("foryou.zagruzhaem") : t("foryou.arg0_pozitsiy", { arg0: count })}
      />

      {forYouLoading && !forYouFeed && (
        <div className="py-16 text-center text-sm text-muted">
          {t("foryou.zagruzhaem_podborku")}
        </div>
      )}

      {forYouFeed && section === "personal" && (
        <div className={ALBUM_GRID}>
          {forYouFeed.personalPlaylists.map((pl) => (
            <PlaylistCard key={`p-${pl.uid}-${pl.kind}`} playlist={pl} />
          ))}
        </div>
      )}

      {forYouFeed && section === "newReleases" && (
        <div className={ALBUM_GRID}>
          {forYouFeed.newReleases.map((alb) => (
            <AlbumCard key={alb.id} album={alb} subtitle="artist" />
          ))}
        </div>
      )}

      {forYouFeed && section === "chart" && (
        <TrackList
          tracks={forYouFeed.chartTracks}
          emptyText={t("foryou.chart_seychas_pust")}
        />
      )}

      {forYouFeed && section === "editorial" && (
        <div className={ALBUM_GRID}>
          {forYouFeed.editorialPlaylists.map((pl) => (
            <PlaylistCard key={`e-${pl.uid}-${pl.kind}`} playlist={pl} />
          ))}
        </div>
      )}

      {forYouFeed && section === "stations" && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {STATION_FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setStationFilter(f.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  stationFilter === f.id
                    ? "bg-accent text-accent-fg"
                    : "bg-surface text-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                {t(f.labelKey)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {stations.map((st) => (
              <button
                key={st.id}
                onClick={() => void startStationWave(st.id, st.name)}
                style={{
                  background: st.bgColor
                    ? `linear-gradient(135deg, ${st.bgColor}cc, ${st.bgColor}44)`
                    : undefined,
                }}
                className="group relative flex h-24 flex-col justify-between overflow-hidden rounded-2xl bg-surface p-4 text-left shadow-md transition-transform hover:scale-[1.02]"
              >
                <div className="text-xs font-medium text-fg/75">
                  {st.subtitle}
                </div>
                <div className="flex items-center gap-2">
                  <Play size={14} weight="fill" className="shrink-0 text-fg" />
                  <span className="truncate font-display text-sm font-bold text-fg">
                    {st.name}
                  </span>
                </div>
                <StationIcon
                  stationId={st.id}
                  fallbackUrl={st.iconUrl}
                  size={44}
                  className="pointer-events-none absolute -bottom-2 -right-2 text-fg/25 opacity-80 transition-transform group-hover:scale-110"
                  fallback={
                    <WaveIcon
                      size={44}
                      weight="duotone"
                      className="pointer-events-none absolute -bottom-2 -right-2 text-fg/15 transition-transform group-hover:scale-110"
                    />
                  }
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function InStyleView({
  artistId,
  artistName,
}: {
  artistId: string;
  artistName: string;
}) {
  const { t } = useTranslation();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauriRuntime()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getInStyleAlbums(artistId)
      .then((res) => {
        if (!cancelled) setAlbums(res);
      })
      .catch(() => {
        if (!cancelled) setAlbums([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [artistId]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 pb-16 sm:px-8 sm:py-10 lg:px-12">
      <PageHeader
        eyebrow={t("foryou.dlya_vas")}
        title={t("foryou.v_stile_arg0", { arg0: artistName })}
        meta={loading ? t("foryou.zagruzhaem") : t("foryou.arg0_albomov", { arg0: albums.length })}
      />

      {loading && (
        <div className="py-16 text-center text-sm text-muted">
          {t("foryou.podbiraem_albomy_pokhozhikh_ispolniteley")}
        </div>
      )}

      {!loading && albums.length === 0 && (
        <div className="py-16 text-center text-sm text-muted">
          {t("foryou.ne_udalos_nayti_albomy_pokhozhikh")}
        </div>
      )}

      {!loading && albums.length > 0 && (
        <div className={ALBUM_GRID}>
          {albums.map((alb) => (
            <AlbumCard key={alb.id} album={alb} subtitle="artist" />
          ))}
        </div>
      )}
    </div>
  );
}
