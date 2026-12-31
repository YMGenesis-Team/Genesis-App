![Users](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgenesis-room-server.rozkoc9.workers.dev%2Fusers&query=%24.users&label=users&style=social&color=8b5cf6)
[![Latest Release](https://img.shields.io/github/v/release/YMGenesis-Team/Genesis-App?label=release&style=flat&color=f59e0b)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest) [![Pre-release](https://img.shields.io/github/v/release/YMGenesis-Team/Genesis-App?include_prereleases&label=alpha&style=flat&color=6366f1)](https://github.com/YMGenesis-Team/Genesis-App/releases) [![Website](https://img.shields.io/badge/website-genesis.ikuza.space-0ea5e9?style=flat)](https://genesis.ikuza.space) [![Issues](https://img.shields.io/github/issues/YMGenesis-Team/Genesis-App?style=flat&color=ef4444)](https://github.com/YMGenesis-Team/Genesis-App/issues) ![License](https://img.shields.io/badge/license-GPL--3.0-16a34a?style=flat-square)
<div align="center">
<img src="public/Genesis Title.svg" alt="Genesis"/>

[![Platforms](https://img.shields.io/badge/Windows-2563eb?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-setup.exe)
[![Platforms](https://img.shields.io/badge/Linux-2563eb?color=white&style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest)
[![Platforms](https://img.shields.io/badge/Android-2563eb?color=green&style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-signed.apk)

**Быстрый, современный и настраиваемый клиент Яндекс Музыки для Windows, Linux и Android.**

[Сайт](https://genesis.ikuza.space) /
[Возможности](#ключевые-возможности) /
[Jam и PRO](#jam-комнаты-20-и-genesis-pro) /
[Демо](#демонстрация-интерфейса) /
[Установка](#установка-и-обновления) /
[FAQ](#faq-и-решение-проблем) /
[Аддоны](#разработка-аддонов) /
[Сборка](#сборка-из-исходников)

<br />
<img src="docs/screenshots/screenshot1.png" alt="Genesis Desktop Preview" width="900" />
</div>

## О проекте

**Genesis** построен на нативном ядре **Rust** с **Tauri 2**, интерфейсом на **React 19** и визуализацией на **Three.js**. Приложение объединяет стриминг, офлайн-воспроизведение, синхронизацию с устройствами (Ynison / Яндекс Станции), совместное прослушивание в **Jam-комнатах 2.0**, живые фоны и конструктор экрана «Сейчас играет», экосистему подписанных аддонов (`.gaddon`) и глубокую интеграцию с **Windows**, **Linux** и **Android**.

Официальный сайт проекта: [**genesis.ikuza.space**](https://genesis.ikuza.space)

---

## Ключевые возможности

### Воспроизведение и звук
- Стриминг музыки, офлайн-кэш и скачивание треков с автоматической подменой на локальную копию без интернета (включая лимиты авто-скачивания любимых треков).
- Поддержка локальных аудиофайлов.
- Эквалайзер (включая аппаратный системный эквалайзер на Android) с авто-профилями и громкостью для каждого устройства вывода.
- Раздельный выбор качества аудио для Wi-Fi и мобильной сети, включая экономный режим.
- Настраиваемый прогрессбар с режимами **«Полоска»**, **«Волна»** (векторный SVG) и **«Спектр»** (3-слойные полупрозрачные волны для баса, средних и высоких частот) раздельно для нижнего плеера и экрана «Сейчас играет».

### «Моя волна» и медиатека
- Гибкая настройка «Моей волны».
- Разделы «Для вас», каталог, обновлённые карточки **«Больше открытий»**, альбомы, исполнители, «Коллекция» и синхронизация закреплённых элементов.

### Экран «Сейчас играет», живые фоны и конструктор
- Режимы отображения **«Стандартный»**, **«Модерн»** и студийный полноэкранный **визуальный конструктор** макета на ПК (слои, инспектор, привязки, шаблоны, Undo/Redo, экспорт/импорт JSON).
- Процедурные живые фоны, включая шейдер **«Жидкий хром»** с реакцией на динамику музыки и настройками свечения, шума и размера пятен.
- Конструктор зон расположения кнопок управления.
- Режим фокуса, динамическая акцентная палитра из обложки и настраиваемые эффекты фона.
- **3D-наклон обложки от гироскопа** на Android с калибровкой и настройкой блика.
- Вкладка и плавающий оверлей **«Для разработчиков»** (`F9` / `Ctrl+Alt+D`) для тонкой настройки шейдеров, волны/спектра таймлайна, палитры и текстов в реальном времени.

### Тексты песен и карточки цитат
- Синхронизированные тексты песен с плавной подсветкой слов.
- Встроенный перевод текстов прямо под оригиналом (Яндекс Переводчик, Google Translate, Bing / Microsoft Edge с автоматическим фолбэком) и локальным кэшированием.
- Генерация и сохранение PNG-карточек с выбранными цитатами.

### Синхронизация устройств (Ynison / Cast / Яндекс Станции)
- Синхронизация и явная передача воспроизведения между ПК, Android и умными колонками.
- Корректная работа с длинными очередями, прогрессом и громкостью.

### Возможности Windows
- Безрамочное окно с запоминанием позиции и размеров, блокировкой в полноэкранном/развёрнутом режиме и режимом одного экземпляра.
- Системный трей и интеграция с системным медиаплеером **Windows SMTC**.
- Глобальные горячие клавиши с настраиваемым **HUD-оверлеем** и выбором монитора.
- Обложка в предпросмотре окна на панели задач и **Discord Rich Presence**.

### Возможности Linux
- Системный трей (**AppIndicator / Ayatana**), XDG-автозапуск и режим одного экземпляра.
- Интеграция с системным медиаплеером через **MPRIS2** (D-Bus).
- Выбор устройства вывода звука (**PulseAudio / PipeWire**).
- Глобальные горячие клавиши (X11) и **Discord Rich Presence** (включая Flatpak/Snap).
- Обработка ссылок `ymgenesis://` и файлов расширений `.gaddon`.
- Поддержка **Wayland** и **X11** с опциональным тумблером отключения DMA-BUF рендерера WebKitGTK в настройках приложения.

### Возможности Android
- **Виджеты для рабочего стола** (4×1, 4×2, «Моя волна», мини-статистика и персональные виджеты) с поддержкой **Material You**, настройкой фона и прозрачности.
- **Android Auto** и встроенный **«Режим авто»** с крупными кнопками и автозапуском по привязанному Bluetooth-устройству.
- Профили энергосбережения (`Производительность` / `Авто` / `Эко`) с автопереключением по заряду и сети.
- Надёжное фоновое воспроизведение с полным восстановлением трека, очереди и состояния «Моей волны» после повторного открытия.

### Статистика и Genesis Wrapped
- Точный учёт фактического времени прослушивания и история с навигацией по периодам («Сегодня», «Неделя», «Месяц», «Год», произвольный диапазон).
- Топы исполнителей и треков, а также годовая сводка **Genesis Wrapped**.

### Экосистема аддонов
- Изолированная песочница (`<iframe sandbox>`) с гранулярной системой разрешений — аддоны не имеют доступа к токену аккаунта.
- Криптографическая проверка подлинности официальных аддонов по подписи **Ed25519** (`Genius`, `Betterify`, `OYD`).
- Встроенный каталог с автообновлением, установка файлов **`.gaddon`** двойным кликом, по URL или ссылке на GitHub с проверкой SHA-256.
- Аварийный безопасный режим (`Ctrl+Shift+Alt+A`) для восстановления при сбое стороннего аддона.

### Оформление и локализация
- Гибкие настройки приложения и динамическая тема.
- Официальная поддержка русского (`ru`) и английского (`en`) языков, переводы сообщества через Crowdin.

---

## Jam-комнаты 2.0 и Genesis PRO

Совместное прослушивание музыки с друзьями в реальном времени без ручной настройки сервера:

- **Подключение** по коду комнаты, ссылке (`genesis.ikuza.space` / `ymgenesis://`) или QR-коду, а также каталог публичных комнат и система друзей.
- **Три режима работы**:
  - **«Радио»** — музыку ставит хост и назначенные DJ, гости слушают синхронно (с возможностью локальной паузы).
  - **«Вечеринка»** — участники вместе наполняют общую очередь и переключают треки.
  - **«По очереди»** — справедливое чередование треков от разных участников комнаты.
- **Управление и модерация**: роли (`хост`, `DJ`, `гость`), передача хоста, кик/бан, общие режимы повтора и автодополнение контекста хоста.

> [!NOTE]
> Подключение к Jam-комнатам в качестве **гостя бесплатно** для всех пользователей.
> Создание собственных комнат, управление правами участников и общей очередью доступно по подписке **Genesis PRO**. Подписка автоматически привязывается к аккаунту Яндекс Музыки — поддерживается оплата через **Lava.top**, а также активация промокодом или ключом.

---

## Демонстрация интерфейса

### Динамические акценты от обложки трека
| | |
| :---: | :---: |
| ![Акцент 1](docs/screenshots/screenshot1.png) | ![Акцент 2](docs/screenshots/screenshot2.png) |

<p align="center">
  <img src="docs/screenshots/video_2.webp" alt="Смена акцентов от трека" width="850" />
</p>

### «Сейчас играет» и синхронизированные тексты
| Сейчас играет| Тексты песен|
| :---: | :---: |
| ![Сейчас играет](docs/screenshots/screenshot3.png) | ![Тексты песен](docs/screenshots/screenshot4.png) |

<p align="center">
  <img src="docs/screenshots/video_3.webp" alt="Работа субтитров в Сейчас играет" width="850" />
</p>

### Визуальный конструктор «Сейчас играет» (ПК)
<p align="center">
  <img src="docs/screenshots/video_4.webp" alt="Визуальный конструктор Сейчас играет" width="850" />
</p>

### Гибкая настройка клиента
<div align="center">

 **Стиль нижнего плеера**

</div>

| Заполняющий | Классический|
| :---: | :---: |
| ![Настройки 1](docs/screenshots/screenshot5.png) | ![Настройки 2](docs/screenshots/screenshot6.png) |
<div align="center">

 **Широкий режим**

</div>



| Выкл | Вкл |
| :---: | :---: |
| ![Страница исполнителя](docs/screenshots/screenshot7.png) | ![Страница исполнителя — широкий режим](docs/screenshots/screenshot8.png) |

### Статистика прослушиваний
<p align="center">
  <img src="docs/screenshots/video_1.webp" alt="Статистика прослушиваний" width="850" />
</p>

### Android
| Моя волна | Коллекция | Сейчас играет | Тексты песен |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/screenshot9.png" alt="Android — Моя волна" width="210" /> | <img src="docs/screenshots/screenshot10.png" alt="Android — Коллекция" width="210" /> | <img src="docs/screenshots/screenshot11.png" alt="Android — Сейчас играет" width="210" /> | <img src="docs/screenshots/screenshot12.png" alt="Android — Тексты песен" width="210" /> |

---

## Установка и обновления

Готовые сборки публикуются на [**GitHub Releases**](https://github.com/YMGenesis-Team/Genesis-App/releases) и на сайте [**genesis.ikuza.space**](https://genesis.ikuza.space):

- **Windows** — установщик `yandex-music-genesis-setup.exe` (NSIS, установка для текущего пользователя, контрольная сумма `.sha256`).
- **Linux** — пакеты `yandex-music-genesis-linux-x86_64.AppImage`, `yandex-music-genesis-linux-amd64.deb` и `yandex-music-genesis-linux-x86_64.rpm` (контрольные суммы `.sha256`). Все Linux-сборки, включая **AppImage**, используют системную библиотеку `webkit2gtk-4.1` без упаковки устаревшего WebKitGTK внутрь пакета.
- **Android** — подписанный `yandex-music-genesis-signed.apk` (контрольная сумма `.sha256`).

> [!IMPORTANT]
> **Linux:** для стабильной работы нужен **WebKitGTK 2.52** или новее. В более старых версиях возможны проблемы с интерфейсом и воспроизведением.
>
> Проверить установленную версию:
> ```bash
> pkg-config --modversion webkit2gtk-4.1
> ```

Приложение оснащено **встроенной проверкой обновлений** с поддержкой двух каналов:
- **Stable** (ветка `main`) — стабильные релизы.
- **Alpha** (ветка `alpha`) — тестовые пре-релизные сборки.

История изменений ведётся в [`CHANGELOG.md`](CHANGELOG.md).

---

## FAQ и решение проблем

<details>
<summary><b>Linux: проблемы с интерфейсом или воспроизведением (старый WebKitGTK)</b></summary>
<br />

Все Linux-пакеты Genesis (включая AppImage) используют системную библиотеку `webkit2gtk-4.1`. Для стабильной работы рекомендуется **WebKitGTK 2.52** или новее.

Проверить установленную версию:
```bash
pkg-config --modversion webkit2gtk-4.1
```
Если версия ниже 2.52, обновите пакет `webkit2gtk-4.1` (или `libwebkit2gtk-4.1-0`) средствами вашего дистрибутива.
</details>

<details>
<summary><b>Linux: лаги анимаций, дёрганая прокрутка или проблемы на Wayland / NVIDIA (DMA-BUF)</b></summary>
<br />

Поведение рендерера WebKitGTK можно переключить вручную в приложении:
**Настройки → Система → Отключить DMA-BUF рендер (совместимость)**.

- По умолчанию параметр **выключен** на AMD/Intel (высокий FPS и плавная прокрутка на Wayland).
- На видеокартах **NVIDIA** и в виртуальных машинах отключение DMA-BUF может устранить артефакты и чёрный экран.

Также можно задать переменную окружения вручную при запуске:
```bash
WEBKIT_DISABLE_DMABUF_RENDERER=0 ./yandex-music-genesis-linux-x86_64.AppImage
# или для режима совместимости:
WEBKIT_DISABLE_DMABUF_RENDERER=1 ./yandex-music-genesis-linux-x86_64.AppImage
```
</details>

<details>
<summary><b>Linux: нет звука или не воспроизводятся треки (GStreamer / PipeWire)</b></summary>
<br />

Убедитесь, что в системе установлены кодеки GStreamer:
- Debian / Ubuntu: `gstreamer1.0-plugins-good`, `gstreamer1.0-plugins-bad`, `gstreamer1.0-libav`
- Fedora: `gstreamer1-plugins-good`, `gstreamer1-plugins-bad-free`, `gstreamer1-libav`
- Arch / CachyOS: `gst-plugins-good`, `gst-plugins-bad`, `gst-libav`

Если звук уходит не на то устройство, выберите нужный выход в настройках аудио Genesis (работает через PipeWire / PulseAudio).
</details>

<details>
<summary><b>Аддоны: приложение не запускается или падает после установки аддона</b></summary>
<br />

- Удерживайте или нажмите **`Ctrl+Shift+Alt+A`** при запуске, чтобы открыть приложение в **безопасном режиме** (без загрузки сторонних аддонов) и удалить/отключить проблемное расширение.
- Файлы `.gaddon` можно устанавливать двойным кликом — перед установкой отобразится окно одобрения разрешений.
- Официальные аддоны `YMGenesis Team` отмечены бейджем подлинности и проверяются по криптографической подписи **Ed25519**.
</details>

<details>
<summary><b>Нашли баг или хотите предложить функцию?</b></summary>
<br />

Создайте задачу в [**GitHub Issues**](https://github.com/YMGenesis-Team/Genesis-App/issues) — укажите вашу ОС, версию Genesis, способ установки (`.exe`, `.AppImage`, `.deb`, `.rpm`, `.apk`) и шаги для воспроизведения.
</details>

---

## Разработка аддонов

Genesis предоставляет **Addon API v1** для создания расширений без этапа сборки (чистый JS/HTML/CSS в изолированной песочнице с упаковкой в `.gaddon`):

- Подробное руководство и справочник API: [`docs/ADDONS.md`](docs/ADDONS.md)
- Типы TypeScript: [`docs/genesis-addon.d.ts`](docs/genesis-addon.d.ts)
- Готовые примеры в [`docs/addon-examples/`](docs/addon-examples/):
  - `now-playing-card` — виджет карточки текущего трека;
  - `mini-visualizer` — мини-визуализатор спектра аудио;
  - `obs-overlay` — локальный HTTP/SSE-оверлей для OBS Studio.

Официальные аддоны `YMGenesis Team` (доступны прямо во встроенном каталоге, с Ed25519-подписью):
- [**Genius**](https://github.com/YMGenesis-Team/Genesis-GENIUS) — тексты с аннотациями, информация о треках/альбомах/артистах и Genius OAuth (Windows, Linux, Android).
- [**Betterify**](https://github.com/YMGenesis-Team/Genesis-Betterify) — Bento-макет, настройка интерфейса, режим «Нуар» и дополнительные визуальные опции (ПК).
- [**OYD (Original Yandex Design)**](https://github.com/YMGenesis-Team/Genesis-OYD) — оригинальные иконки и элементы оформления Яндекс Музыки (Windows, Android).

---

## Сборка из исходников

<details>
<summary><b>Инструкция по сборке из исходников (Windows, Linux, Android)</b></summary>
<br />

### Требования
- **Node.js** (LTS) и `npm`
- **Rust** (`rustup`, stable toolchain)
- Системные зависимости **Tauri 2**:
  - **Windows:** Microsoft Visual Studio C++ Build Tools, WebView2
  - **Linux:** `libwebkit2gtk-4.1-dev` (рекомендуется WebKitGTK 2.52+), `libayatana-appindicator3-dev`, `librsvg2-dev`, `libgtk-3-dev`, `libdbus-1-dev`, `libssl-dev`, `pkg-config`, `patchelf`, `rpm`, `desktop-file-utils`, `gstreamer1.0-plugins-good`, `gstreamer1.0-plugins-bad`, `gstreamer1.0-libav`
  - **Android (для сборки APK):** Android SDK, NDK и Java 17+

### Команды

```bash
# Установка зависимостей фронтенда
npm install

# Запуск в режиме разработки (Desktop)
npm run tauri dev

# Сборка релизной версии (Desktop)
npm run tauri build

# Быстрая релизная сборка (профиль release-fast)
npm run tauri:build:fast

# Сборка Linux пакетов (.AppImage, .deb, .rpm)
npm run tauri:linux

# Сборка Android APK (arm64)
npm run tauri:android:arm64
```

Полезные скрипты для разработки:

```bash
npm run typecheck    # Проверка типов TypeScript
npm test             # Запуск unit-тестов (node --test)
npm run icons:sync   # Синхронизация локальных UI-иконок
npm run icons:check  # Проверка реестра иконок
```
</details>

---

## Архитектура проекта

<details>
<summary><b>Структура репозитория</b></summary>
<br />

```text
Genesis-app/
├── src/                    # Фронтенд (React 19, TypeScript, Tailwind CSS v4, Zustand, Three.js)
│   ├── app/                # Оболочки DesktopShell / MobileShell, Sidebar, TitleBar
│   ├── features/           # Модули: плеер, волна, тексты, Jam, статистика, настройки и др.
│   ├── addons/             # Рантайм, песочница, разрешения и SDK-мост аддонов
│   ├── audio/              # Аудиодвижок
│   ├── i18n/               # Локализация (ru, en)
│   └── icons/              # Компонент и резолвер локальных иконок
├── src-tauri/              # Хост Tauri 2 (Rust + интеграция с Windows, Linux и Android)
│   ├── src/                # Команды, трей, SMTC, MPRIS2, горячие клавиши, HUD, Discord RPC, обновления, аддоны
│   └── android-audio/      # Нативный фоновый сервис Android (GenesisAudioService)
├── crates/                 # Внутренние Rust-крейты
│   ├── ym-api/             # Клиент API Яндекс Музыки
│   ├── ym-ynison/          # Протокол синхронизации устройств Ynison
│   ├── ym-stream/          # Потоковое воспроизведение и кэширование
│   └── ym-storage/         # Локальное хранилище, статистика и кэш
├── docs/                   # Документация, примеры аддонов и реестр
├── public/icons/           # Локальные UI-иконки и иконки станций (icons.json)
├── scripts/                # Вспомогательные скрипты (сборка Linux AppImage, i18n, иконки)
└── tests/                  # Автотесты
```
</details>

---

## Локализация

Официально поддерживаются **русский (`ru`)** и **английский (`en`)** языки. Переводы сообщества ведутся через **Crowdin** (конфигурация в [`crowdin.yml`](crowdin.yml)). Подробнее о работе с переводами в [`docs/I18N.md`](docs/I18N.md).

---

## Благодарности

Спасибо людям, которые помогли развитию проекта:

<a href="https://github.com/irltyro"><img src="https://wsrv.nl/?url=github.com/irltyro.png&w=44&h=44&fit=cover&mask=circle&output=png" width="20" height="20" align="absmiddle" alt="irltyro" /></a> <a href="https://github.com/irltyro"><b>@irltyro</b></a> - помощь в порте для Linux

---

## Отказ от ответственности и лицензия

Genesis является **неофициальным** сторонним клиентом и не связан с компанией Яндекс. Товарный знак «Яндекс Музыка» и весь аудиоконтент принадлежат их правообладателям. Для работы требуется собственный аккаунт Яндекс Музыки.

Исходный код распространяется под лицензией **GPL-3.0** (см. [`LICENSE`](LICENSE)).

<div align="center">

<a href="https://ikuza.space"><img src="https://raw.githubusercontent.com/ikuza47/ikuza47/refs/heads/main/files/ikuza.space.logo.svg" alt="ikuza.space" style=" height: 56px; opacity: 0.12; transition: opacity 0.3s;"></a>

</div>
