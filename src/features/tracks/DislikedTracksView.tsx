import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { HeartBreak, MagnifyingGlass } from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type TrackItem } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { PageHeader } from "../common/Section";
import { TrackList } from "./TrackList";
import { useTranslation } from "react-i18next";

interface DislikedTracksViewProps {
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}

export function DislikedTracksView({
  scrollContainerRef,
}: DislikedTracksViewProps) {
  const { t } = useTranslation();
  const { account, dislikedIds } = useAppStore(
    useShallow((s) => ({ account: s.account, dislikedIds: s.dislikedIds })),
  );
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!account || !isTauriRuntime()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getDislikedTracks()
      .then((res) => {
        if (!cancelled) setTracks(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [account]);

  const visibleTracks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    // Keep tracks that are still in dislikedIds, or keep all loaded ones so the user can re-toggle without instant jump
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [tracks, filter]);

  const activeCount = useMemo(
    () => tracks.filter((t) => dislikedIds.has(t.id)).length,
    [tracks, dislikedIds],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <PageHeader
        eyebrow={t("tracks.nastroyki_mediateka")}
        title={t("tracks.ne_nravitsya")}
        meta={
          loading
            ? t("tracks.zagruzhaem_dizlayknutye_treki")
            : t("tracks.arg0_trekov_propuskayutsya_pri_avtoperekho", { arg0: activeCount })
        }
        actions={
          <div className="flex w-full items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2 sm:w-64">
            <MagnifyingGlass
              size={15}
              weight="regular"
              className="text-subtle"
            />
            <input
              aria-label={t("tracks.filtr_dizlayknutykh_trekov")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t("tracks.filtr_po_nazvaniyu")}
              className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus-visible:outline-none"
            />
          </div>
        }
      />

      {!loading && visibleTracks.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          <HeartBreak size={36} weight="duotone" className="text-subtle" />
          <div className="text-sm text-muted">
            {filter.trim()
              ? t("tracks.nichego_ne_naydeno_po_filtru")
              : t("tracks.spisok_ne_nravitsya_pust")}
          </div>
        </div>
      ) : (
        <TrackList
          tracks={visibleTracks}
          scrollContainerRef={scrollContainerRef}
          emptyText={
            loading ? t("tracks.zagruzhaem_spisok") : t("tracks.spisok_ne_nravitsya_pust")
          }
        />
      )}
    </div>
  );
}
