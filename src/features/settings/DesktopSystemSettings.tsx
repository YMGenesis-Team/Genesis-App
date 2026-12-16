import { useEffect, useId, useState } from "react";
import { isTauriRuntime, tauriApi } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSwitch,
} from "./SettingsPrimitives";

export function DesktopSystemSettings({
  highlightedId,
}: {
  highlightedId?: string | null;
}) {
  const {
    closeToTray,
    useNativeTitlebar,
    discordRpcEnabled,
    discordClientId,
    discordShowButton,
    setCloseToTray,
    setUseNativeTitlebar,
    setDiscordRpcEnabled,
    setDiscordClientId,
    setDiscordShowButton,
  } = useAppStore();

  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [autostartMinimized, setAutostartMinimized] = useState(true);
  const [autostartError, setAutostartError] = useState<string | null>(null);
  const discordInputId = useId();
  const discordDescId = useId();

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void tauriApi
      .getAutostartStatus()
      .then((st) => {
        setAutostartEnabled(st.enabled);
        setAutostartMinimized(st.enabled ? st.minimized : true);
      })
      .catch(() => {});
  }, []);

  async function updateAutostart(enabled: boolean, minimized: boolean) {
    setAutostartError(null);
    if (!isTauriRuntime()) {
      setAutostartEnabled(enabled);
      setAutostartMinimized(minimized);
      return;
    }
    try {
      const res = await tauriApi.setAutostartStatus(enabled, minimized);
      setAutostartEnabled(res.enabled);
      setAutostartMinimized(res.minimized);
    } catch (err) {
      setAutostartError(String(err));
    }
  }

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title="Система и интеграции"
        description="Поведение окна в трее, автозапуск с Windows и статус прослушивания в Discord"
      />

      <SettingsGroup title="Окно и автозапуск">
        <SettingsRow
          id="setting-titlebar-mode"
          highlighted={highlightedId === "setting-titlebar-mode"}
          stacked
          title="Заголовок окна (тайтлбар)"
          description="Модифицированный встроен в интерфейс Genesis, стандартный использует системную рамку Windows"
          control={
            <SettingsSegmented
              ariaLabel="Заголовок окна"
              columns={2}
              value={useNativeTitlebar ? "native" : "custom"}
              onChange={(v) => setUseNativeTitlebar(v === "native")}
              options={[
                { id: "custom", label: "Модифицированный" },
                { id: "native", label: "Стандартный" },
              ]}
            />
          }
        />

        <SettingsRow
          id="setting-tray"
          highlighted={highlightedId === "setting-tray"}
          title="Сворачивать в трей при закрытии"
          description="Нажатие на крестик прячет окно в трей, музыка продолжает играть. Полный выход — через меню трея"
          control={
            <SettingsSwitch
              checked={closeToTray}
              label="Сворачивать в трей при закрытии"
              onChange={setCloseToTray}
            />
          }
        />

        <SettingsRow
          id="setting-autostart"
          highlighted={highlightedId === "setting-autostart"}
          title="Запускать вместе с Windows"
          description="Автоматический старт Genesis при входе в систему"
          control={
            <SettingsSwitch
              checked={autostartEnabled}
              label="Запускать вместе с Windows"
              onChange={(next) => void updateAutostart(next, autostartMinimized)}
            />
          }
        />

        {autostartEnabled && (
          <SettingsRow
            id="setting-autostart-minimized"
            highlighted={highlightedId === "setting-autostart-minimized"}
            title="Запускать свёрнутым в трей"
            description="При автозапуске не открывать главное окно поверх рабочего стола"
            control={
              <SettingsSwitch
                checked={autostartMinimized}
                label="Запускать свёрнутым в трей"
                onChange={(next) => void updateAutostart(true, next)}
              />
            }
          />
        )}
      </SettingsGroup>

      {autostartError && (
        <div
          role="alert"
          className="rounded-xl bg-danger/15 px-4 py-2.5 text-xs text-danger ring-1 ring-danger/25"
        >
          {autostartError}
        </div>
      )}

      <SettingsGroup title="Discord Rich Presence">
        <SettingsRow
          id="setting-discord"
          highlighted={highlightedId === "setting-discord"}
          title="Статус «Слушает» в Discord"
          description="Отображает текущий трек, обложку и таймлайн в профиле Discord (скрывается на паузе)"
          control={
            <SettingsSwitch
              checked={discordRpcEnabled}
              label="Включить Discord Rich Presence"
              onChange={setDiscordRpcEnabled}
            />
          }
        />

        {discordRpcEnabled && (
          <>
            <SettingsRow
              id="setting-discord-button"
              highlighted={highlightedId === "setting-discord-button"}
              title="Кнопка «Слушать в Яндекс Музыке»"
              description="Добавляет ссылку на текущий трек в карточке профиля Discord"
              control={
                <SettingsSwitch
                  checked={discordShowButton}
                  label="Показывать кнопку ссылки в Discord"
                  onChange={setDiscordShowButton}
                />
              }
            />

            <div
              id="setting-discord-client"
              className={`scroll-mt-6 space-y-2 px-5 py-3.5 transition-colors last:rounded-b-2xl ${
                highlightedId === "setting-discord-client" ? "bg-accent/[0.08]" : ""
              }`}
            >
              <div>
                <label
                  htmlFor={discordInputId}
                  className="text-sm font-semibold text-fg"
                >
                  Свой Discord Application Client ID (опционально)
                </label>
                <p
                  id={discordDescId}
                  className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]"
                >
                  Оставь пустым для стандартного ID или укажи ID своего приложения
                  из Discord Developer Portal
                </p>
              </div>
              <input
                id={discordInputId}
                type="text"
                aria-describedby={discordDescId}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={discordClientId}
                onChange={(e) => setDiscordClientId(e.target.value)}
                placeholder="По умолчанию (1124055337234858005)"
                className="min-h-[38px] w-full rounded-xl bg-bg/60 px-3.5 py-2 font-mono text-xs text-fg ring-1 ring-border/50 placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>
          </>
        )}
      </SettingsGroup>
    </div>
  );
}
