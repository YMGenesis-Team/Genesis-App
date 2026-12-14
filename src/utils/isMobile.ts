import { useEffect, useState } from "react";
import { useAppStore } from "../store/appStore";

export function isMobilePlatform(): boolean {
  if (typeof navigator !== "undefined") {
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      return true;
    }
  }
  return typeof window !== "undefined" && window.innerWidth < 768;
}

export function useIsMobile(): boolean {
  const platform = useAppStore((s) => s.bootstrap?.platform);
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 768,
  );

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 768);
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return platform === "android" || narrow;
}
