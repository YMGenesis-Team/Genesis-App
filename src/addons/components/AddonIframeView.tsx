import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { addonRuntime } from "../addonRuntime";
import { useAddonStore } from "../addonStore";

export function AddonIframeView({
  addonId,
  file,
  viewId,
  data,
  className = "",
  style,
}: {
  addonId: string;
  file: string;
  viewId: string;
  data?: unknown;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { t } = useTranslation();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const runtimeStatus = useAddonStore((s) => s.runtimeStatus[addonId]);

  const built = useMemo(() => {
    if (runtimeStatus !== "running") return null;
    return addonRuntime.buildViewSrcdoc(addonId, file, viewId, data);
  }, [addonId, file, viewId, data, runtimeStatus]);

  useEffect(() => {
    const el = iframeRef.current;
    if (!el || !built) return;
    return addonRuntime.registerViewIframe(addonId, viewId, el, built.token);
  }, [addonId, viewId, built]);

  if (!built) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl bg-surface/50 p-6 text-xs text-muted ${className}`}
        style={style}
      >
        {t("addons.view_unavailable", {
          defaultValue: "Addon view is unavailable or addon is stopped.",
        })}
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title={`${addonId}:${viewId}`}
      sandbox="allow-scripts"
      srcDoc={built.srcdoc}
      className={`border-0 bg-transparent ${className}`}
      style={style}
    />
  );
}
