import type { CSSProperties } from "react";
import manifest from "virtual:icons-manifest";
import { resolveIconSpec, resolveStationIconSpec } from "./resolveIcon";
import type {
  AppIconProps,
  IconProps,
  IconsManifest,
  ResolvedIconSpec,
} from "./types";

export const ICON_MANIFEST: IconsManifest = manifest;

const TAILWIND_SIZE_CLASS_RE = /(?:^|\s)(?:[a-z0-9-]+:)*[wh]-/;
const TAILWIND_DISPLAY_CLASS_RE =
  /(?:^|\s)(?:hidden|block|inline|inline-block|flex|inline-flex|grid|inline-grid)(?:\s|$)/;

function toCssSize(value: number | string): string {
  return typeof value === "number" ? `${value}px` : value;
}

function buildTransform(
  mirrored: boolean | undefined,
  scale: number,
  existing: string | undefined
): string | undefined {
  const parts: string[] = [];
  if (existing) parts.push(existing);
  if (mirrored) parts.push("scaleX(-1)");
  if (scale !== 1) parts.push(`scale(${scale})`);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function renderResolvedIcon(
  spec: ResolvedIconSpec,
  props: IconProps & {
    fallbackLabel?: string;
    iconName?: string;
    iconWeight?: string;
  }
) {
  const {
    size,
    color,
    mirrored,
    className,
    style,
    alt,
    title,
    id,
    role,
    fallbackLabel,
    iconName,
    iconWeight,
    "aria-hidden": ariaHiddenProp,
    "aria-label": ariaLabelProp,
    ...restAria
  } = props;

  const hasTailwindSize =
    size === undefined &&
    typeof className === "string" &&
    TAILWIND_SIZE_CLASS_RE.test(className);

  const dimensionStyle: CSSProperties =
    size !== undefined
      ? { width: toCssSize(size), height: toCssSize(size) }
      : hasTailwindSize
        ? {}
        : { width: "1em", height: "1em" };

  const transform = buildTransform(mirrored, spec.scale, style?.transform);
  const effectiveAriaHidden =
    ariaHiddenProp !== undefined
      ? ariaHiddenProp
      : ariaLabelProp || alt
        ? undefined
        : true;

  const hasDisplayClass =
    typeof className === "string" && TAILWIND_DISPLAY_CLASS_RE.test(className);
  const displayClass = hasDisplayClass ? "" : "inline-block ";

  if (spec.renderMode === "tint") {
    const maskUrl = `url("${spec.url.replace(/"/g, '\\"')}")`;
    return (
      <span
        id={id}
        role={role ?? (ariaLabelProp ? "img" : undefined)}
        title={title}
        aria-hidden={effectiveAriaHidden}
        aria-label={ariaLabelProp}
        data-genesis-icon={iconName}
        data-genesis-icon-weight={iconWeight}
        {...restAria}
        style={{
          ...dimensionStyle,
          backgroundColor: color ?? "currentColor",
          maskImage: maskUrl,
          WebkitMaskImage: maskUrl,
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskPosition: "center",
          WebkitMaskPosition: "center",
          maskSize: "contain",
          WebkitMaskSize: "contain",
          ...style,
          ...(transform ? { transform } : {}),
        }}
        className={`${displayClass}shrink-0 align-middle ${className ?? ""}`}
      />
    );
  }

  return (
    <img
      id={id}
      src={spec.url}
      alt={alt ?? ariaLabelProp ?? fallbackLabel ?? ""}
      title={title}
      role={role}
      draggable={false}
      aria-hidden={effectiveAriaHidden}
      aria-label={ariaLabelProp}
      data-genesis-icon={iconName}
      data-genesis-icon-weight={iconWeight}
      {...restAria}
      style={{
        ...dimensionStyle,
        objectFit: "contain",
        ...style,
        ...(transform ? { transform } : {}),
      }}
      className={`${displayClass}shrink-0 align-middle select-none ${
        className ?? ""
      }`}
    />
  );
}

/**
 * Renders any local UI or custom icon registered in `public/icons/icons.json`.
 * - `.svg` files automatically tint to `currentColor` via CSS mask.
 * - `.png` / `.webp` / `.jpg` files render in original colors via `<img>` with `object-contain`.
 * - Override via `"colorMode": "tint" | "original"` in `icons.json`.
 */
export function AppIcon({
  name,
  section,
  weight = "regular",
  ...rest
}: AppIconProps) {
  const spec = resolveIconSpec(ICON_MANIFEST, name, weight, section);
  if (!spec) {
    return null;
  }
  return renderResolvedIcon(spec, { ...rest, iconName: name, iconWeight: weight });
}

/**
 * Renders a Yandex Music Wave station icon, prioritizing manual overrides
 * in `public/icons/icons.json` (`stations[stationId]`) over the locally cached URL.
 */
export function StationIcon({
  stationId,
  fallbackUrl,
  fallback,
  ...rest
}: IconProps & {
  stationId: string;
  fallbackUrl?: string | null;
  fallback?: React.ReactNode;
}) {
  const spec = resolveStationIconSpec(ICON_MANIFEST, stationId, fallbackUrl);
  if (!spec) {
    return fallback ? <>{fallback}</> : null;
  }
  return renderResolvedIcon(spec, rest);
}
