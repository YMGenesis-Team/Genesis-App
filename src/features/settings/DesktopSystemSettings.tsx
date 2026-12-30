import { useEffect, useId, useState } from "react";
import { isTauriRuntime, tauriApi, type LinuxDmabufStatus } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSwitch,
} from "./SettingsPrimitives";
import { useTranslation } from "react-i18next";

export function DesktopSystemSettings({
  highlightedId,
}: {
  highlightedId?: string | null;
}) {
  const { t } = useTranslation();
  const {
    closeToTray,
    highPriorityBackground,
    useNativeTitlebar,
    titlebarShowPlaybackInfo,
    titlebarShowVersion,
    rememberWindowState,
    lockWindowInFullscreen,
    winTaskbarCoverPreview,
    discordRpcEnabled,
    discordClientId,
    discordShowButton,
    setCloseToTray,
    setHighPriorityBackground,
    setUseNativeTitlebar,
    setTitlebarShowPlaybackInfo,
    setTitlebarShowVersion,
    setRememberWindowState,
    setLockWindowInFullscreen,
    setWinTaskbarCoverPreview,
    setDiscordRpcEnabled,
    setDiscordClientId,
    setDiscordShowButton,
  } = useAppStore();

  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [autostartMinimized, setAutostartMinimized] = useState(true);
  const [autostartError, setAutostartError] = useState<string | null>(null);
  const [prioritySupported, setPrioritySupported] = useState(false);
  const [bootFlagsEnabled, setBootFlagsEnabled] = useState(false);
  const [dmabufStatus, setDmabufStatus] = useState<LinuxDmabufStatus | null>(null);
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
    void tauriApi
      .getPriorityStatus()
      .then((st) => {
        setPrioritySupported(st.supported);
        setBootFlagsEnabled(st.bootFlagsEnabled);
      })
      .catch(() => {});
    void tauriApi
      .getLinuxDmabufStatus()
      .then(setDmabufStatus)
      .catch(() => {});
  }, []);

  const priorityRestartRequired =
    prioritySupported && highPriorityBackground !== bootFlagsEnabled;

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
        title={t("settings.sistema_i_integratsii")}
      />

      <SettingsGroup title={t("settings.okno_i_avtozapusk")}>
        <SettingsRow
          id="setting-titlebar-mode"
          highlighted={highlightedId === "setting-titlebar-mode"}
          stacked
          title={t("settings.zagolovok_okna_taytlbar")}
          control={
            <SettingsSegmented
              ariaLabel={t("settings.zagolovok_okna")}
              columns={2}
              value={useNativeTitlebar ? "native" : "custom"}
              onChange={(v) => setUseNativeTitlebar(v === "native")}
              options={[
                { id: "custom", label: t("settings.modifitsirovannyy") },
                { id: "native", label: t("settings.standartnyy") },
              ]}
            />
          }
        />

        <SettingsRow
          id="setting-titlebar-playback-info"
          highlighted={highlightedId === "setting-titlebar-playback-info"}
          title={t("settings.istochnik_v_taytlbare", {
            defaultValue: "Источник воспроизведения в тайтлбаре",
          })}
          control={
            <SettingsSwitch
              checked={titlebarShowPlaybackInfo}
              label={t("settings.istochnik_v_taytlbare", {
                defaultValue: "Источник воспроизведения в тайтлбаре",
              })}
              onChange={setTitlebarShowPlaybackInfo}
            />
          }
        />

        <SettingsRow
          id="setting-titlebar-version"
          highlighted={highlightedId === "setting-titlebar-version"}
          title={t("settings.versiya_v_taytlbare", {
            defaultValue: "Версия приложения в тайтлбаре",
          })}
          control={
            <SettingsSwitch
              checked={titlebarShowVersion}
              label={t("settings.versiya_v_taytlbare", {
                defaultValue: "Версия приложения в тайтлбаре",
              })}
              onChange={setTitlebarShowVersion}
            />
          }
        />

        <SettingsRow
          id="setting-lock-window-fullscreen"
          highlighted={highlightedId === "setting-lock-window-fullscreen"}
          title={t("settings.lock_window_fullscreen", {
            defaultValue: "Блокировать окно в полном экране",
          })}
          description={t("settings.lock_window_fullscreen_desc", {
            defaultValue:
              "Запрещает перетаскивание и изменение размера окна, пока оно развёрнуто или в полноэкранном режиме",
          })}
          control={
            <SettingsSwitch
              checked={lockWindowInFullscreen}
              label={t("settings.lock_window_fullscreen", {
                defaultValue: "Блокировать окно в полном экране",
              })}
              onChange={setLockWindowInFullscreen}
            />
          }
        />

        <SettingsRow
          id="setting-remember-window-state"
          highlighted={highlightedId === "setting-remember-window-state"}
          title={t("settings.sohranyat_pozitsiyu_i_razmer_okna")}
          control={
            <SettingsSwitch
              checked={rememberWindowState}
              label={t("settings.sohranyat_pozitsiyu_i_razmer_okna")}
              onChange={setRememberWindowState}
            />
          }
        />

        <SettingsRow
          id="setting-tray"
          highlighted={highlightedId === "setting-tray"}
          title={t("settings.svorachivat_v_trey_pri_zakrytii")}
          control={
            <SettingsSwitch
              checked={closeToTray}
              label={t("settings.svorachivat_v_trey_pri_zakrytii")}
              onChange={setCloseToTray}
            />
          }
        />

        <SettingsRow
          id="setting-win-taskbar-cover-preview"
          highlighted={highlightedId === "setting-win-taskbar-cover-preview"}
          title={t("settings.oblozhka_v_predprosmotre_okna", {
            defaultValue: "Обложка в предпросмотре окна",
          })}
          description={t("settings.oblozhka_v_predprosmotre_okna_desc", {
            defaultValue:
              "Показывать обложку трека вместо экрана приложения при наведении на панель задач",
          })}
          control={
            <SettingsSwitch
              checked={winTaskbarCoverPreview}
              label={t("settings.oblozhka_v_predprosmotre_okna", {
                defaultValue: "Обложка в предпросмотре окна",
              })}
              onChange={setWinTaskbarCoverPreview}
            />
          }
        />

        <SettingsRow
          id="setting-high-priority-bg"
          highlighted={highlightedId === "setting-high-priority-bg"}
          title={t("settings.vysokiy_prioritet_v_fone")}
          description={t("settings.povyshaet_prioritet_protsessov_windows_otk")}
          control={
            <SettingsSwitch
              checked={highPriorityBackground}
              label={t("settings.vysokiy_prioritet_v_fone")}
              onChange={setHighPriorityBackground}
            />
          }
        />

        {priorityRestartRequired && (
          <div className="flex flex-col gap-2.5 bg-accent/[0.08] px-5 py-3 text-xs text-fg/85 sm:flex-row sm:items-center sm:justify-between">
            <span>
              {t("settings.chtoby_primenit_parametry_dvizhka_webview2")}
            </span>
            <button
              type="button"
              onClick={() => void tauriApi.relaunchApp().catch(() => {})}
              className="shrink-0 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg transition-opacity hover:opacity-90"
            >
              {t("settings.perezapustit")}
            </button>
          </div>
        )}

        {dmabufStatus?.supported && (
          <>
            <SettingsRow
              id="setting-linux-disable-dmabuf"
              highlighted={highlightedId === "setting-linux-disable-dmabuf"}
              title="Отключить DMA-BUF рендер (совместимость)"
              description={
                "По умолчанию DMA-BUF включён для плавного UI на AMD/Intel и автоматически отключается только на NVIDIA и в виртуальных машинах. Включите эту опцию при белом экране или вылетах WebKitGTK." +
                (dmabufStatus.envOverride
                  ? " (переопределено переменной WEBKIT_DISABLE_DMABUF_RENDERER)"
                  : "")
              }
              control={
                <SettingsSwitch
                  checked={dmabufStatus.disabled}
                  disabled={dmabufStatus.envOverride}
                  label="Отключить DMA-BUF рендер (совместимость)"
                  onChange={(next) =>
                    void tauriApi
                      .setLinuxDisableDmabuf(next)
                      .then(setDmabufStatus)
                      .catch(() => {})
                  }
                />
              }
            />
            {dmabufStatus.restartRequired && (
              <div className="flex flex-col gap-2.5 bg-accent/[0.08] px-5 py-3 text-xs text-fg/85 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Чтобы применить режим рендера WebKitGTK, перезапустите приложение.
                </span>
                <button
                  type="button"
                  onClick={() => void tauriApi.relaunchApp().catch(() => {})}
                  className="shrink-0 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg transition-opacity hover:opacity-90"
                >
                  {t("settings.perezapustit")}
                </button>
              </div>
            )}
          </>
        )}

        <SettingsRow
          id="setting-autostart"
          highlighted={highlightedId === "setting-autostart"}
          title={t("settings.zapuskat_vmeste_s_windows")}
          control={
            <SettingsSwitch
              checked={autostartEnabled}
              label={t("settings.zapuskat_vmeste_s_windows")}
              onChange={(next) => void updateAutostart(next, autostartMinimized)}
            />
          }
        />

        {autostartEnabled && (
          <SettingsRow
            id="setting-autostart-minimized"
            highlighted={highlightedId === "setting-autostart-minimized"}
            title={t("settings.zapuskat_svyornutym_v_trey")}
            control={
              <SettingsSwitch
                checked={autostartMinimized}
                label={t("settings.zapuskat_svyornutym_v_trey")}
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
          title={t("settings.status_slushaet_v_discord")}
          control={
            <SettingsSwitch
              checked={discordRpcEnabled}
              label={t("settings.vklyuchit_discord_rich_presence")}
              onChange={setDiscordRpcEnabled}
            />
          }
        />

        {discordRpcEnabled && (
          <>
            <SettingsRow
              id="setting-discord-button"
              highlighted={highlightedId === "setting-discord-button"}
              title={t("settings.knopka_slushat_v_yandeks_muzyke")}
              control={
                <SettingsSwitch
                  checked={discordShowButton}
                  label={t("settings.pokazyvat_knopku_ssylki_v_discord")}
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
                  {t("settings.svoy_discord_application_client_id")}
                </label>
                <p
                  id={discordDescId}
                  className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]"
                >
                  {t("settings.ostav_pustym_dlya_standartnogo_id")}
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
                placeholder={t("settings.po_umolchaniyu_1124055337234858005")}
                className="min-h-[38px] w-full rounded-xl bg-bg/60 px-3.5 py-2 font-mono text-xs text-fg ring-1 ring-border/50 placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>
          </>
        )}
      </SettingsGroup>
    </div>
  );
}
