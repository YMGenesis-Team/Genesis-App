import { ShieldCheck } from "../../icons";

export function OfficialAddonBadge({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <span
      title="Подтверждено криптографической подписью YMGenesis Team"
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/14 font-semibold text-accent ring-1 ring-accent/25 ${
        compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
      }`}
    >
      <ShieldCheck size={compact ? 10 : 11} weight="fill" aria-hidden="true" />
      <span>Официальный</span>
    </span>
  );
}
