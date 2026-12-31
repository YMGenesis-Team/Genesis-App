![Users](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgenesis-room-server.rozkoc9.workers.dev%2Fusers&query=%24.users&label=users&style=social&color=8b5cf6)
[![Latest Release](https://img.shields.io/github/v/release/YMGenesis-Team/Genesis-App?label=release&style=flat&color=f59e0b)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest) [![Pre-release](https://img.shields.io/github/v/release/YMGenesis-Team/Genesis-App?include_prereleases&label=alpha&style=flat&color=6366f1)](https://github.com/YMGenesis-Team/Genesis-App/releases) ![License](https://img.shields.io/badge/license-GPL--3.0-16a34a?style=flat-square)
<div align="center">
<img src="public/Genesis Title.svg" alt="Genesis"/>

[![Platforms](https://img.shields.io/badge/Windows-2563eb?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-setup.exe)
[![Platforms](https://img.shields.io/badge/Linux-2563eb?color=white&style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest)
[![Platforms](https://img.shields.io/badge/Android-2563eb?color=green&style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-signed.apk)

**Быстрый, современный и настраиваемый клиент Яндекс Музыки для Windows, Linux и Android.**

[Возможности](#ключевые-возможности) /
[Скриншоты и демо](#демонстрация-интерфейса) /
[Установка](#установка-и-обновления) /
[Аддоны](#разработка-аддонов) /
[Сборка](#сборка-из-исходников) /
[Архитектура](#архитектура-проекта)

<br />
<img src="docs/screenshots/screenshot1.png" alt="Genesis Desktop Preview" width="900" />
</div>

## О проекте

**Genesis** построен на нативном ядре **Rust** с **Tauri 2**, интерфейсом на **React 19** и визуализацией на **Three.js**. Приложение объединяет стриминг, офлайн-воспроизведение, синхронизацию с устройствами (Ynison / Яндекс Станции), совместное прослушивание в Jam-комнатах *(функционал Genesis PRO)*, гибкий конструктор экрана «Сейчас играет», систему аддонов и глубокую интеграцию с Windows, Linux и Android.

---

## Ключевые возможности

### Воспроизведение и звук
- Стриминг музыки, офлайн-кэш и скачивание треков с автоматической подменой на локальную копию без интернета.
- Поддержка локальных аудиофайлов.
- Эквалайзер (включая аппаратный системный эквалайзер на Android) с авто-профилями и громкостью для каждого устройства вывода.

### «Моя волна» и медиатека
- Гибкая настройка «Моей волны»
- Разделы «Для вас», каталог, альбомы, исполнители, «Коллекция» и синхронизация закреплённых элементов.

### Экран «Сейчас играет» и визуальный конструктор
- Режимы отображения **«Стандартный»**, **«Модерн»** и полноэкранный **визуальный конструктор** макета на ПК:
- Конструктор зон расположения кнопок управления.
- Режим фокуса, динамическая акцентная палитра из обложки и настраиваемые эффекты фона.
- **3D-наклон обложки от гироскопа** на Android с калибровкой и настройкой блика.

### Тексты песен и карточки цитат
- Синхронизированные тексты песен.
- Встроенный перевод текстов прямо под оригиналом с локальным кэшированием.
- Генерация и сохранение PNG-карточек с выбранными цитатами.

### Jam-комнаты (совместное прослушивание)
- Создание комнат и подключение в реальном времени по коду, ссылке (`genesis.ikuza.space` / `ymgenesis://`) или QR-коду.
- Система друзей, статусы, роли (`хост`, `DJ`, `гость`), модерация (кик, бан, передача хоста), общие режимы повтора и автодополнение контекста.

### Синхронизация устройств (Ynison / Cast / Яндекс Станции)
- Синхронизация и явная передача воспроизведения между ПК, Android и умными колонками.
- Корректная работа с длинными очередями, прогрессом и громкостью.

### Возможности Windows
- Безрамочное окно с запоминанием позиции и размеров, режим одного экземпляра.
- Системный трей и интеграция с системным медиаплеером **Windows SMTC**.
- Глобальные горячие клавиши с настраиваемым **HUD-оверлеем** и выбором монитора.
- **Discord Rich Presence**.

### Возможности Linux
- Системный трей (**AppIndicator / Ayatana**) и режим одного экземпляра.
- Интеграция с системным медиаплеером через **MPRIS** (D-Bus).
- Выбор устройства вывода звука (**PulseAudio / PipeWire**).
- Глобальные горячие клавиши и **Discord Rich Presence**.
- Поддержка **Wayland** и **X11** (включая опциональную настройку отключения DMA-BUF рендерера WebKit в настройках приложения).

### Возможности Android
- **Виджеты для рабочего стола** (4×1, 4×2, «Моя волна», мини-статистика и персональные виджеты) с поддержкой **Material You**, настройкой фона и прозрачности.
- **Android Auto** и встроенный **«Режим авто»** с крупными кнопками и автозапуском по привязанному Bluetooth-устройству.
- Профили энергосбережения (`Производительность` / `Авто` / `Эко`) с автопереключением по заряду и сети.

### Статистика и Genesis Wrapped
- История прослушиваний с навигацией по периодам («Сегодня», «Неделя», «Месяц», «Год», произвольный диапазон).
- Топы исполнителей и треков, а также годовая сводка **Genesis Wrapped**.

### Экосистема аддонов
- Изолированная песочница (`<iframe sandbox>`) с гранулярной системой разрешений - аддоны не имеют доступа к токену аккаунта.
- Встроенный каталог расширений, установка из `.zip` / `.gaddon`, по URL или ссылке на GitHub с проверкой SHA-256.

### Оформление и локализация
- Гибкие настройки приложения и динамическая тема.
- Официальная поддержка русского (`ru`) и английского (`en`) языков, переводы сообщества через Crowdin.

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

Готовые сборки публикуются на странице [**GitHub Releases**](https://github.com/YMGenesis-Team/Genesis-App/releases):

- **Windows**  установщик `yandex-music-genesis-setup.exe` (NSIS, установка для текущего пользователя, контрольная сумма `.sha256`).
- **Linux**  пакеты `yandex-music-genesis-linux-x86_64.AppImage`, `yandex-music-genesis-linux-amd64.deb` и `yandex-music-genesis-linux-x86_64.rpm` (контрольные суммы `.sha256`). Все Linux-сборки, включая **AppImage**, используют системную библиотеку `webkit2gtk-4.1` без упаковки устаревшего WebKitGTK внутрь пакета.
- **Android**  подписанный `yandex-music-genesis-signed.apk` (контрольная сумма `.sha256`).

> [!IMPORTANT]
> **Linux:** для стабильной работы нужен **WebKitGTK 2.52** или новее. В более старых версиях возможны проблемы с интерфейсом и воспроизведением.
>
> Проверить установленную версию:
> ```bash
> pkg-config --modversion webkit2gtk-4.1
> ```

Приложение оснащено **встроенной проверкой обновлений** с поддержкой двух каналов:
- **Stable** (ветка `main`) стабильные релизы.
- **Alpha** (ветка `alpha`)  тестовые пре-релизные сборки.

История изменений ведётся в [`CHANGELOG.md`](CHANGELOG.md).

---

## Разработка аддонов

Genesis предоставляет **Addon API v1** для создания расширений без этапа сборки (чистый JS/HTML/CSS в изолированной песочнице):

- Подробное руководство и справочник API: [`docs/ADDONS.md`](docs/ADDONS.md)
- Типы TypeScript: [`docs/genesis-addon.d.ts`](docs/genesis-addon.d.ts)
- Готовые примеры в [`docs/addon-examples/`](docs/addon-examples/):
  - `now-playing-card`  виджет карточки текущего трека;
  - `mini-visualizer`  мини-визуализатор спектра аудио;
  - `obs-overlay`  локальный HTTP/SSE-оверлей для OBS Studio.

---

## Сборка из исходников

### Требования
- **Node.js** (LTS) и `npm`
- **Rust** (`rustup`, stable toolchain)
- Системные зависимости **Tauri 2**:
  - Windows: Microsoft Visual Studio C++ Build Tools, WebView2
  - Linux: `libwebkit2gtk-4.1-dev` (рекомендуется WebKitGTK 2.52+), `libayatana-appindicator3-dev`, `librsvg2-dev`, `libgtk-3-dev`, `libdbus-1-dev`, `libssl-dev`, `pkg-config`, `patchelf`, `rpm`, `desktop-file-utils`, `gstreamer1.0-plugins-good`, `gstreamer1.0-plugins-bad`, `gstreamer1.0-libav`
  - Android (для сборки APK): Android SDK, NDK и Java 17+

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

---

## Архитектура проекта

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
│   ├── src/                # Команды, трей, SMTC, горячие клавиши, HUD, Discord RPC, обновления, аддоны
│   └── android-audio/      # Нативный фоновый сервис Android (GenesisAudioService)
├── crates/                 # Внутренние Rust-крейты
│   ├── ym-api/             # Клиент API Яндекс Музыки
│   ├── ym-ynison/          # Протокол синхронизации устройств Ynison
│   ├── ym-stream/          # Потоковое воспроизведение и кэширование
│   └── ym-storage/         # Локальное хранилище, статистика и кэш
├── docs/                   # Документация, примеры аддонов и реестр
├── public/icons/           # Локальные UI-иконки и иконки станций (icons.json)
├── scripts/                # Вспомогательные скрипты (i18n, иконки)
└── tests/                  # Автотесты
```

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
