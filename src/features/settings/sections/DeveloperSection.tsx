import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowClockwise, Check, Copy } from "../../../icons";
import { useAppStore } from "../../../store/appStore";
import {
  DEFAULT_DEVELOPER_CONFIG,
  parseDeveloperConfig,
  serializeDeveloperConfig,
  type DeveloperConfig,
} from "../../../utils/developerConfig";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
} from "../SettingsPrimitives";

export interface SliderFieldDef<K extends keyof DeveloperConfig> {
  key: keyof DeveloperConfig[K] & string;
  label: string;
  description: string;
  min: number;
  max: number;
  step: number;
}

export const LIQUID_CHROME_FIELDS: SliderFieldDef<"liquidChrome">[] = [
  {
    key: "scale",
    label: "Масштаб шума (s)",
    description: "nx = rx * s / 1000 — плотность узора Перлина",
    min: 0.4,
    max: 10,
    step: 0.1,
  },
  {
    key: "warpDepth",
    label: "Глубина искажения (d)",
    description: "Базовая сила domain warping (wx, wy)",
    min: 0,
    max: 6,
    step: 0.05,
  },
  {
    key: "warpBassBoost",
    label: "Усиление искажения от баса",
    description: "Добавка к глубине d при ударах баса",
    min: 0,
    max: 3,
    step: 0.05,
  },
  {
    key: "driftSpeedX",
    label: "Дрейф по X",
    description: "Горизонтальная скорость смещения текстуры",
    min: -0.5,
    max: 0.5,
    step: 0.005,
  },
  {
    key: "driftSpeedY",
    label: "Дрейф по Y",
    description: "Вертикальная скорость смещения текстуры",
    min: -0.5,
    max: 0.5,
    step: 0.005,
  },
  {
    key: "warpDriftAmp",
    label: "Амплитуда покачивания warp",
    description: "Плавное колебание вектора искажения",
    min: 0,
    max: 1.5,
    step: 0.02,
  },
  {
    key: "timeBaseSpeed",
    label: "Базовая скорость времени",
    description: "Минимальная скорость движения текстуры при тихом треке",
    min: 0,
    max: 3,
    step: 0.02,
  },
  {
    key: "timeEnergyBoost",
    label: "Ускорение от энергии трека",
    description: "Множитель скорости времени от общей громкости",
    min: 0,
    max: 4,
    step: 0.05,
  },
  {
    key: "timeBassBoost",
    label: "Ускорение от баса",
    description: "Множитель скорости времени от низких частот",
    min: 0,
    max: 4,
    step: 0.05,
  },
  {
    key: "energyWeight",
    label: "Вес общей энергии",
    description: "Влияние общей энергии трека на яркость акцентной карты",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "bassWeight",
    label: "Вес баса",
    description: "Влияние баса на проявление акцентных цветов",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "accentMin",
    label: "Мин. акцент на карте",
    description: "Сила акцентных цветов при нулевой мощности трека",
    min: 0,
    max: 1,
    step: 0.02,
  },
  {
    key: "accentMax",
    label: "Макс. акцент на карте",
    description: "Сила акцентных цветов на пиках трека",
    min: 0,
    max: 1,
    step: 0.02,
  },
  {
    key: "bandWidth",
    label: "Толщина яркой нити",
    description: "Ширина ядра светящейся контурной полосы",
    min: 0.004,
    max: 0.08,
    step: 0.002,
  },
  {
    key: "glowWidth",
    label: "Ширина мягкого ореола",
    description: "Размер градиентного свечения вокруг полос",
    min: 0.01,
    max: 0.25,
    step: 0.005,
  },
  {
    key: "coreWhite",
    label: "Белизна центра нити",
    description: "Подмешивание белого цвета в центр контурной полосы",
    min: 0,
    max: 1,
    step: 0.02,
  },
  {
    key: "colorMixScale",
    label: "Смешивание цветов",
    description: "Плавность перехода между основным и вторичным акцентом",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "ambientTint",
    label: "Акцентный оттенок фона",
    description: "Лёгкое подмешивание акцентного цвета в тёмный фон",
    min: 0,
    max: 0.4,
    step: 0.01,
  },
  {
    key: "noiseStrength",
    label: "Сила шума (Noise)",
    description: "Интенсивность плёночной зернистости при включённом шуме",
    min: 0,
    max: 0.25,
    step: 0.005,
  },
  {
    key: "maxAlpha",
    label: "Макс. непрозрачность",
    description: "Верхний предел альфа-канала фона",
    min: 0.1,
    max: 1,
    step: 0.02,
  },
];

export const COVER_SHADER_FIELDS: SliderFieldDef<"coverShader">[] = [
  {
    key: "timeScale",
    label: "Скорость волн",
    description: "Множитель времени для синусоидальных волн",
    min: 0.05,
    max: 1.5,
    step: 0.02,
  },
  {
    key: "timeBassBoost",
    label: "Ускорение от баса",
    description: "Увеличение скорости времени при басе",
    min: 0,
    max: 4,
    step: 0.05,
  },
  {
    key: "waveFreqX",
    label: "Частота волн X",
    description: "Горизонтальная частота интерференции",
    min: 0.5,
    max: 10,
    step: 0.1,
  },
  {
    key: "waveFreqY",
    label: "Частота волн Y",
    description: "Вертикальная частота интерференции",
    min: 0.5,
    max: 10,
    step: 0.1,
  },
  {
    key: "bassWaveAmp",
    label: "Амплитуда волны от баса",
    description: "Сдвиг световой полосы при басе",
    min: 0,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "energyGlowBoost",
    label: "Усиление свечения от энергии",
    description: "Прирост яркости полосы на мощных участках",
    min: 0,
    max: 1.5,
    step: 0.02,
  },
  {
    key: "vignetteInner",
    label: "Внутренний радиус виньетки",
    description: "Начало затухания от центра",
    min: 0,
    max: 0.8,
    step: 0.02,
  },
  {
    key: "vignetteOuter",
    label: "Внешний радиус виньетки",
    description: "Полное затухание к краям",
    min: 0.3,
    max: 1.5,
    step: 0.02,
  },
  {
    key: "maxAlpha",
    label: "Макс. непрозрачность",
    description: "Верхний предел альфа-канала",
    min: 0.1,
    max: 1,
    step: 0.02,
  },
];

export const WAVE_ORB_FIELDS: SliderFieldDef<"waveOrb">[] = [
  {
    key: "baseAmp",
    label: "Базовая деформация",
    description: "Постоянная амплитуда 3D-волн на сфере",
    min: 0,
    max: 0.4,
    step: 0.01,
  },
  {
    key: "bassAmp",
    label: "Деформация от баса",
    description: "Амплитуда выступов от низких частот",
    min: 0,
    max: 0.8,
    step: 0.01,
  },
  {
    key: "midAmp",
    label: "Деформация от средних",
    description: "Амплитуда от средних частот",
    min: 0,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "fresnelPower",
    label: "Степень Френеля",
    description: "Ширина контурного свечения сферы",
    min: 0.5,
    max: 6,
    step: 0.1,
  },
  {
    key: "fresnelIntensity",
    label: "Яркость Френеля",
    description: "Базовая интенсивность контурного свечения",
    min: 0,
    max: 3,
    step: 0.05,
  },
  {
    key: "fresnelBassBoost",
    label: "Френель от баса",
    description: "Дополнительное свечение контура на басах",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "specPower",
    label: "Резкость блика",
    description: "Экспонента зеркального блика (Phong/Blinn)",
    min: 4,
    max: 128,
    step: 1,
  },
  {
    key: "specIntensity",
    label: "Яркость блика",
    description: "Базовая яркость верхнего блика",
    min: 0,
    max: 1.5,
    step: 0.02,
  },
  {
    key: "specTrebleBoost",
    label: "Блик от высоких частот",
    description: "Усиление блика от treble",
    min: 0,
    max: 1.5,
    step: 0.02,
  },
];

export const AUDIO_REACTIVE_FIELDS: SliderFieldDef<"audioReactive">[] = [
  {
    key: "energySmoothing",
    label: "Сглаживание энергии",
    description: "Скорость реакции на общую громкость (0.01 — плавно, 0.5 — резко)",
    min: 0.01,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "bassSmoothing",
    label: "Сглаживание баса",
    description: "Скорость реакции на удары баса",
    min: 0.01,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "colorLerp",
    label: "Скорость смены цветов",
    description: "Плавность перетекания палитры между треками",
    min: 0.005,
    max: 0.3,
    step: 0.005,
  },
  {
    key: "opacityLerp",
    label: "Скорость появления/затухания",
    description: "Плавность изменения прозрачности при паузе",
    min: 0.005,
    max: 0.3,
    step: 0.005,
  },
];

export const PROGRESS_WAVE_FIELDS: SliderFieldDef<"progressWave">[] = [
  {
    key: "baseAmp",
    label: "Базовая амплитуда",
    description: "Минимальная высота волны во время воспроизведения",
    min: 0,
    max: 4,
    step: 0.05,
  },
  {
    key: "maxEnergyAmp",
    label: "Макс. добавка от энергии",
    description: "Ограничение дополнительной высоты волны на пиках",
    min: 0,
    max: 6,
    step: 0.05,
  },
  {
    key: "bassWeight",
    label: "Вес баса",
    description: "Вклад низких частот в амплитуду волны",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "midWeight",
    label: "Вес средних",
    description: "Вклад средних частот в амплитуду волны",
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: "energyGain",
    label: "Усиление реакции",
    description: "Общий множитель аудио-энергии для амплитуды",
    min: 0,
    max: 6,
    step: 0.1,
  },
  {
    key: "ampSmoothing",
    label: "Сглаживание амплитуды",
    description: "Плавность изменения высоты волны",
    min: 0.01,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "phaseBaseSpeed",
    label: "Базовая скорость",
    description: "Скорость движения волны при тихом звуке",
    min: 0,
    max: 10,
    step: 0.1,
  },
  {
    key: "phaseBassBoost",
    label: "Ускорение от баса",
    description: "Прирост скорости волны на ударах баса",
    min: 0,
    max: 10,
    step: 0.1,
  },
  {
    key: "frequency",
    label: "Частота (длина волны)",
    description: "Плотность изгибов волны по горизонтали",
    min: 0.02,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "edgeFadePx",
    label: "Затухание по краям (px)",
    description: "Длина плавного схода волны к прямой линии на краях",
    min: 1,
    max: 60,
    step: 1,
  },
  {
    key: "organicMix",
    label: "Неповторяемость волн",
    description: "Смешивание гармоник и огибающей (0 — ровная синусоида, 1 — разная высота и длина)",
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: "spectrumBassGain",
    label: "Спектр: усиление баса",
    description: "Чувствительность передней ленты к низким частотам",
    min: 0,
    max: 15,
    step: 0.2,
  },
  {
    key: "spectrumMidGain",
    label: "Спектр: усиление средних",
    description: "Чувствительность средней ленты к средним частотам",
    min: 0,
    max: 15,
    step: 0.2,
  },
  {
    key: "spectrumTrebleGain",
    label: "Спектр: усиление высоких",
    description: "Чувствительность дальней ленты к высоким частотам",
    min: 0,
    max: 15,
    step: 0.2,
  },
  {
    key: "spectrumMaxHeight",
    label: "Спектр: макс. высота (px)",
    description: "Ограничение максимального размаха лент спектра",
    min: 2,
    max: 32,
    step: 0.5,
  },
  {
    key: "spectrumFillOpacity",
    label: "Спектр: заливка слоёв",
    description: "Непрозрачность мягкой заливки под лентами спектра",
    min: 0,
    max: 0.8,
    step: 0.02,
  },
  {
    key: "spectrumStrokeOpacity",
    label: "Спектр: яркость контуров",
    description: "Непрозрачность верхних линий лент спектра",
    min: 0.1,
    max: 1,
    step: 0.05,
  },
  {
    key: "spectrumFreqSpread",
    label: "Спектр: разброс частот",
    description: "Насколько различается длина волн между слоями",
    min: 0.2,
    max: 3,
    step: 0.05,
  },
];

export interface ColorFieldDef<K extends keyof DeveloperConfig> {
  key: keyof DeveloperConfig[K] & string;
  label: string;
  description: string;
  fallbackHex: string;
}

export const LYRICS_COLOR_FIELDS: ColorFieldDef<"lyrics">[] = [
  {
    key: "activeColor",
    label: "Цвет активного текста",
    description: "Пусто = авто (белый)",
    fallbackHex: "#ffffff",
  },
  {
    key: "inactiveColor",
    label: "Цвет неактивного текста",
    description: "Пусто = авто (белый)",
    fallbackHex: "#ffffff",
  },
  {
    key: "wordGlowColor",
    label: "Цвет тени играющего слова",
    description: "Пусто = цвет акцента",
    fallbackHex: "#7c5cff",
  },
];

export const LYRICS_FIELDS: SliderFieldDef<"lyrics">[] = [
  {
    key: "activeOpacity",
    label: "Непрозрачность активной строки",
    description: "Яркость текущей строки и спетых слов",
    min: 0.2,
    max: 1,
    step: 0.02,
  },
  {
    key: "pastOpacity",
    label: "Непрозрачность прошлых строк",
    description: "Яркость уже проигранных строк",
    min: 0.05,
    max: 1,
    step: 0.02,
  },
  {
    key: "upcomingOpacity",
    label: "Непрозрачность будущих строк",
    description: "Яркость строк, которые ещё не начались",
    min: 0.05,
    max: 1,
    step: 0.02,
  },
  {
    key: "unsungWordOpacity",
    label: "Непрозрачность неспетого слова",
    description: "Яркость слов в активной строке до их начала",
    min: 0.05,
    max: 1,
    step: 0.02,
  },
  {
    key: "wordGlowOpacity",
    label: "Яркость тени слова",
    description: "Сила свечения drop-shadow у пословной подсветки",
    min: 0,
    max: 1,
    step: 0.02,
  },
  {
    key: "wordGlowRadius",
    label: "Радиус тени слова (px)",
    description: "Размер свечения вокруг поющегося слова",
    min: 0,
    max: 32,
    step: 1,
  },
  {
    key: "activeScale",
    label: "Масштаб активной строки",
    description: "Увеличение текущей строки (1 = без увеличения)",
    min: 0.95,
    max: 1.15,
    step: 0.005,
  },
  {
    key: "wordLiftPx",
    label: "Подъём поющегося слова (px)",
    description: "Смещение активного слова вверх во время пения",
    min: 0,
    max: 8,
    step: 0.25,
  },
  {
    key: "wordGradientSoftness",
    label: "Мягкость градиента слова (%)",
    description: "Ширина плавного перехода заливки внутри слова",
    min: 0.5,
    max: 25,
    step: 0.5,
  },
  {
    key: "inactiveBlurPx",
    label: "Размытие неактивных строк (px)",
    description: "Эффект фокуса как в Apple Music (0 = выключено)",
    min: 0,
    max: 8,
    step: 0.25,
  },
  {
    key: "lineTransitionMs",
    label: "Длительность перехода (мс)",
    description: "Скорость анимации смены активной строки",
    min: 0,
    max: 1000,
    step: 20,
  },
];

export const COVER_PALETTE_FIELDS: SliderFieldDef<"coverPalette">[] = [
  {
    key: "minLightness",
    label: "Мин. яркость (L)",
    description: "Отсеивать слишком тёмные пиксели обложки",
    min: 0,
    max: 0.5,
    step: 0.01,
  },
  {
    key: "maxLightness",
    label: "Макс. яркость (L)",
    description: "Отсеивать слишком светлые/белые пиксели обложки",
    min: 0.5,
    max: 1,
    step: 0.01,
  },
  {
    key: "minSaturation",
    label: "Мин. насыщенность (S)",
    description: "Отсеивать тусклые/серые пиксели (0 — разрешены все)",
    min: 0,
    max: 0.8,
    step: 0.01,
  },
  {
    key: "quantStep",
    label: "Шаг квантования",
    description: "Размер корзины группировки похожих цветов (меньше — точнее)",
    min: 4,
    max: 64,
    step: 2,
  },
  {
    key: "satWeight",
    label: "Вес насыщенности",
    description: "Приоритет ярких насыщенных цветов при выборе",
    min: 0,
    max: 5,
    step: 0.1,
  },
  {
    key: "targetLightness",
    label: "Целевая яркость",
    description: "Предпочитаемый уровень яркости основного цвета",
    min: 0.15,
    max: 0.85,
    step: 0.01,
  },
  {
    key: "lightnessPenalty",
    label: "Штраф за отклонение L",
    description: "Сила снижения оценки при удалении от целевой яркости",
    min: 0,
    max: 3,
    step: 0.05,
  },
  {
    key: "secondaryMinDist",
    label: "Мин. дистанция 2-го цвета",
    description: "Минимальное отличие вторичного цвета от основного (RGB)",
    min: 10,
    max: 220,
    step: 5,
  },
];

export function DeveloperSection({
  highlightedId = null,
}: {
  highlightedId?: string | null;
}) {
  const { t } = useTranslation();
  const {
    developerConfig,
    setDeveloperConfig,
    patchDeveloperConfig,
    resetDeveloperConfig,
  } = useAppStore(
    useShallow((s) => ({
      developerConfig: s.developerConfig,
      setDeveloperConfig: s.setDeveloperConfig,
      patchDeveloperConfig: s.patchDeveloperConfig,
      resetDeveloperConfig: s.resetDeveloperConfig,
    })),
  );

  const [jsonText, setJsonText] = useState(() =>
    serializeDeveloperConfig(developerConfig),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setJsonText(serializeDeveloperConfig(developerConfig));
  }, [developerConfig]);

  async function handleCopy() {
    const serialized = serializeDeveloperConfig(developerConfig);
    try {
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      setJsonError(null);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setJsonError("Не удалось скопировать в буфер обмена");
    }
  }

  async function handlePasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setJsonError("Буфер обмена пуст");
        return;
      }
      setJsonText(text);
      const parsed = parseDeveloperConfig(text);
      if (!parsed.ok) {
        setJsonError(parsed.error);
        return;
      }
      setDeveloperConfig(parsed.config);
      setJsonError(null);
      setApplied(true);
      window.setTimeout(() => setApplied(false), 1800);
    } catch {
      setJsonError("Нет доступа к буферу — вставьте JSON в поле ниже и нажмите «Применить»");
    }
  }

  function handleApplyJson() {
    const parsed = parseDeveloperConfig(jsonText);
    if (!parsed.ok) {
      setJsonError(parsed.error);
      return;
    }
    setDeveloperConfig(parsed.config);
    setJsonError(null);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 1800);
  }

  function renderSliderGroup<K extends keyof DeveloperConfig>(
    section: K,
    title: string,
    fields: SliderFieldDef<K>[],
  ) {
    const values = developerConfig[section];
    const defaults = DEFAULT_DEVELOPER_CONFIG[section];
    return (
      <SettingsGroup title={title}>
        <div className="flex items-center justify-end px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => resetDeveloperConfig(section)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-fg/60 transition-colors hover:bg-hover hover:text-fg"
          >
            <ArrowClockwise size={12} weight="bold" />
            <span>{t("settings.sbrosit", { defaultValue: "Сбросить группу" })}</span>
          </button>
        </div>
        {fields.map((field) => {
          const val = Number(values[field.key]);
          const defVal = Number(defaults[field.key]);
          const isModified = Math.abs(val - defVal) > 1e-6;
          return (
            <SettingsRow
              key={`${section}.${field.key}`}
              id={`setting-dev-${section}-${field.key}`}
              highlighted={
                highlightedId === `setting-dev-${section}-${field.key}`
              }
              title={
                <span className="inline-flex items-center gap-2">
                  <span>{field.label}</span>
                  {isModified && (
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  )}
                </span>
              }
              description={field.description}
              control={
                <div className="flex w-full min-w-[210px] items-center gap-2.5 sm:w-auto">
                  <input
                    type="range"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={val}
                    aria-label={field.label}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next)) {
                        patchDeveloperConfig(section, {
                          [field.key]: next,
                        } as Partial<DeveloperConfig[K]>);
                      }
                    }}
                    className="h-1.5 w-32 cursor-pointer accent-accent sm:w-36"
                  />
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={Number(val.toFixed(3))}
                    aria-label={`${field.label} value`}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next)) {
                        patchDeveloperConfig(section, {
                          [field.key]: next,
                        } as Partial<DeveloperConfig[K]>);
                      }
                    }}
                    className="w-[70px] rounded-lg bg-bg/70 px-2 py-1 text-right font-mono text-xs text-fg ring-1 ring-border/45 focus:outline-none focus:ring-accent"
                  />
                </div>
              }
            />
          );
        })}
      </SettingsGroup>
    );
  }

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_developer", {
          defaultValue: "Для разработчиков",
        })}
        description={t("settings.developer_section_desc", {
          defaultValue:
            "Скрытые переменные шейдеров и аудио-реакции. Все изменения применяются в реальном времени.",
        })}
      />

      <SettingsGroup
        title={t("settings.developer_config_io", {
          defaultValue: "Конфиг переменных (JSON)",
        })}
      >
        <div className="space-y-3 px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg transition-transform hover:scale-[1.01] active:scale-[0.99]"
            >
              {copied ? (
                <Check size={14} weight="bold" />
              ) : (
                <Copy size={14} weight="bold" />
              )}
              <span>{copied ? "Скопировано" : "Копировать конфиг"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handlePasteFromClipboard()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
            >
              <span>Вставить из буфера</span>
            </button>

            <button
              type="button"
              onClick={handleApplyJson}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-bg/60 px-3.5 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
            >
              {applied && <Check size={14} weight="bold" className="text-accent" />}
              <span>{applied ? "Применено" : "Применить JSON"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetDeveloperConfig();
                setJsonError(null);
              }}
              className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-fg/65 transition-colors hover:bg-hover hover:text-fg"
            >
              <ArrowClockwise size={14} weight="bold" />
              <span>Сбросить всё</span>
            </button>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => {
              setJsonText(e.target.value);
              setJsonError(null);
            }}
            spellCheck={false}
            rows={8}
            aria-label="JSON конфигурация разработчика"
            className="w-full rounded-xl bg-bg/75 p-3 font-mono text-[11px] leading-relaxed text-fg/90 ring-1 ring-border/45 focus:outline-none focus:ring-accent"
          />

          {jsonError && (
            <div className="rounded-lg border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {jsonError}
            </div>
          )}
        </div>
      </SettingsGroup>

      {renderSliderGroup(
        "liquidChrome",
        "Живой фон: «Жидкий хром»",
        LIQUID_CHROME_FIELDS,
      )}
      {renderSliderGroup(
        "coverShader",
        "Живой фон: «Шейдер под обложку»",
        COVER_SHADER_FIELDS,
      )}
      {renderSliderGroup(
        "waveOrb",
        "3D-орб «Моей волны»",
        WAVE_ORB_FIELDS,
      )}
      {renderSliderGroup(
        "audioReactive",
        "Аудио-реакция и сглаживание",
        AUDIO_REACTIVE_FIELDS,
      )}
      {renderSliderGroup(
        "progressWave",
        "Волна прогрессбара",
        PROGRESS_WAVE_FIELDS,
      )}
      {renderSliderGroup(
        "coverPalette",
        "Выбор цвета с обложки",
        COVER_PALETTE_FIELDS,
      )}
      <SettingsGroup title="Лирики (цвета и поведение)">
        <div className="flex items-center justify-end px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => resetDeveloperConfig("lyrics")}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-fg/60 transition-colors hover:bg-hover hover:text-fg"
          >
            <ArrowClockwise size={12} weight="bold" />
            <span>{t("settings.sbrosit", { defaultValue: "Сбросить группу" })}</span>
          </button>
        </div>
        {LYRICS_COLOR_FIELDS.map((field) => {
          const val = developerConfig.lyrics[field.key];
          return (
            <SettingsRow
              key={`lyrics.${field.key}`}
              id={`setting-dev-lyrics-${field.key}`}
              highlighted={highlightedId === `setting-dev-lyrics-${field.key}`}
              title={field.label}
              description={field.description}
              control={
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={val || field.fallbackHex}
                    aria-label={field.label}
                    onChange={(e) =>
                      patchDeveloperConfig("lyrics", {
                        [field.key]: e.target.value,
                      })
                    }
                    className="h-7 w-9 cursor-pointer rounded-md border-0 bg-transparent p-0"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchDeveloperConfig("lyrics", {
                        [field.key]: "",
                      })
                    }
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                      !val
                        ? "bg-accent/20 text-accent"
                        : "bg-bg/70 text-fg/70 ring-1 ring-border/45 hover:bg-hover"
                    }`}
                  >
                    Авто
                  </button>
                </div>
              }
            />
          );
        })}
        {LYRICS_FIELDS.map((field) => {
          const val = Number(developerConfig.lyrics[field.key]);
          const defVal = Number(DEFAULT_DEVELOPER_CONFIG.lyrics[field.key]);
          const isModified = Math.abs(val - defVal) > 1e-6;
          return (
            <SettingsRow
              key={`lyrics.${field.key}`}
              id={`setting-dev-lyrics-${field.key}`}
              highlighted={highlightedId === `setting-dev-lyrics-${field.key}`}
              title={
                <span className="inline-flex items-center gap-2">
                  <span>{field.label}</span>
                  {isModified && (
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  )}
                </span>
              }
              description={field.description}
              control={
                <div className="flex w-full min-w-[210px] items-center gap-2.5 sm:w-auto">
                  <input
                    type="range"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={val}
                    aria-label={field.label}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next)) {
                        patchDeveloperConfig("lyrics", {
                          [field.key]: next,
                        });
                      }
                    }}
                    className="h-1.5 w-32 cursor-pointer accent-accent sm:w-36"
                  />
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={Number(val.toFixed(3))}
                    aria-label={`${field.label} value`}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next)) {
                        patchDeveloperConfig("lyrics", {
                          [field.key]: next,
                        });
                      }
                    }}
                    className="w-[70px] rounded-lg bg-bg/70 px-2 py-1 text-right font-mono text-xs text-fg ring-1 ring-border/45 focus:outline-none focus:ring-accent"
                  />
                </div>
              }
            />
          );
        })}
      </SettingsGroup>
    </div>
  );
}
