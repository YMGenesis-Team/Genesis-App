![Users](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgenesis-room-server.rozkoc9.workers.dev%2Fusers&query=%24.users&label=users&style=social&color=8b5cf6)
[![Latest Release](https://img.shields.io/github/v/release/YMGenesis-Team/Genesis-App?label=release&style=flat&color=f59e0b)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest) [![Pre-release](https://img.shields.io/github/v/release/YMGenesis-Team/Genesis-App?include_prereleases&label=alpha&style=flat&color=6366f1)](https://github.com/YMGenesis-Team/Genesis-App/releases) [![Website](https://img.shields.io/badge/site-genesis.ikuza.space-0ea5e9?style=flat)](https://genesis.ikuza.space) ![License](https://img.shields.io/badge/license-GPL--3.0-16a34a?style=flat-square)
<div align="center">
<img src="public/Genesis Title.svg" alt="Genesis"/>

**Клиент Яндекс Музыки для Windows, Linux и Android.**

[Сайт](https://genesis.ikuza.space) /
[Демо](#демонстрация-интерфейса) /
[Возможности](#возможности) /
[Jam](#jam-комнаты) /
[Установка](#установка-и-обновления) /
[FAQ](#faq) /
[Аддоны](#разработка-аддонов) /
[Сборка](#сборка-из-исходников)
</div>

<div align="center">

[![Windows (.exe)](https://img.shields.io/badge/Windows%20(.exe)-2563eb?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-setup.exe)
[![Linux (AppImage)](https://img.shields.io/badge/Linux%20(AppImage)-334155?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-linux-x86_64.AppImage)
[![Linux (.deb)](https://img.shields.io/badge/Linux%20(.deb)-334155?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-linux-amd64.deb)
[![Linux (.rpm)](https://img.shields.io/badge/Linux%20(.rpm)-334155?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-linux-x86_64.rpm)
[![Android (.apk)](https://img.shields.io/badge/Android%20(.apk)-16a34a?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest/download/yandex-music-genesis-signed.apk)

[![Открыть релиз](https://img.shields.io/badge/Открыть%20релиз-f59e0b?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases/latest)
[![Открыть пре-релиз](https://img.shields.io/badge/Открыть%20пре--релиз-6366f1?style=flat-square)](https://github.com/YMGenesis-Team/Genesis-App/releases)
[![Поддержать](https://img.shields.io/badge/Поддержать-ec4899?style=flat-square)](https://app.lava.top/ymgenesis?tabId=donate)

</div>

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

## О проекте

**Genesis** написан на **Rust** (Tauri 2) и **React 19**. Есть стриминг и офлайн-кэш, синхронизация с другими устройствами и Яндекс Станциями, совместное прослушивание в Jam-комнатах, гибкая настройка интерфейса и поддержка расширений (аддонов).

Сайт проекта: [genesis.ikuza.space](https://genesis.ikuza.space)

---

## Возможности

### Музыка и звук
- Стриминг, скачивание треков для офлайна и локальные аудиофайлы.
- Настройка «Моей волны», «Для вас», каталог, альбомы, исполнители, «Коллекция» и закреплённые элементы.
- Эквалайзер (на Android работает и системный) с отдельными профилями и громкостью для каждого устройства вывода.
- Раздельное качество звука для Wi-Fi и мобильной сети.
- Синхронизированные тексты песен со встроенным переводом и сохранением цитат в PNG.
- Синхронизация и передача воспроизведения между ПК, телефоном и Яндекс Станциями.
- Статистика прослушиваний по периодам и годовая сводка **Genesis Wrapped**.

### Внешний вид
- Экран «Сейчас играет» в режимах «Стандартный», «Модерн» и собственный конструктор макета на ПК.
- Живые фоны (в том числе «Жидкий хром») и динамические акценты от обложки трека.
- Настраиваемый прогрессбар: «Полоска», «Волна» или «Спектр».
- Русский и английский интерфейс (переводы сообщества на Crowdin).

### Windows и Linux
- Системный трей, работа в одном экземпляре и автозапуск.
- Глобальные горячие клавиши (на Windows с HUD-оверлеем), управление медиа с клавиатуры и Discord Rich Presence.
- На Linux: выбор устройства вывода звука (PipeWire / PulseAudio), поддержка Wayland и X11.

### Android
- Виджеты на рабочий стол (4×1, 4×2, «Моя волна», статистика и персональные) с Material You.
- Android Auto и «Режим авто» с автозапуском по Bluetooth.
- Режимы энергосбережения (`Производительность` / `Авто` / `Эко`) и 3D-наклон обложки от гироскопа.
- Фоновое воспроизведение с восстановлением очереди после повторного открытия.

### Аддоны
- Встроенный каталог с автообновлением и установка файлов `.gaddon` двойным кликом, по ссылке или с GitHub.
- Отдельные разрешения для каждого аддона: доступа к токену аккаунта у них нет.

---

## Jam-комнаты

Совместное прослушивание с друзьями в реальном времени. Подключиться можно по коду, ссылке или QR-коду, также есть друзья и список публичных комнат.

- **Радио** — музыку ставит хост и DJ, гости слушают синхронно (при желании можно поставить на паузу только у себя).
- **Вечеринка** — все участники добавляют треки в общую очередь и управляют воспроизведением.
- **По очереди** — треки от разных участников чередуются.

Есть роли (`хост`, `DJ`, `гость`), передача хоста и модерация. Заходить в комнаты гостем можно **бесплатно**, создание своих комнат доступно по подписке **Genesis PRO** (привязывается к аккаунту Яндекс Музыки, оплата через Lava.top или промокод).

---

## Установка и обновления

Сборки выкладываются на [GitHub Releases](https://github.com/YMGenesis-Team/Genesis-App/releases) и на [genesis.ikuza.space](https://genesis.ikuza.space):

- **Windows:** `yandex-music-genesis-setup.exe` (установка для текущего пользователя).
- **Linux:** `yandex-music-genesis-linux-x86_64.AppImage`, `yandex-music-genesis-linux-amd64.deb`, `yandex-music-genesis-linux-x86_64.rpm` (все пакеты, включая AppImage, используют системный `webkit2gtk-4.1`).
- **Android:** `yandex-music-genesis-signed.apk`.

> [!IMPORTANT]
> **Linux:** для стабильной работы нужен **WebKitGTK 2.52** или новее. В более старых версиях возможны проблемы с интерфейсом и воспроизведением.
>
> Проверить версию:
> ```bash
> pkg-config --modversion webkit2gtk-4.1
> ```

Обновления проверяются прямо в приложении (каналы **Stable** и **Alpha**). Список изменений: [`CHANGELOG.md`](CHANGELOG.md).

---

## FAQ

<details>
<summary><b>Linux: проблемы с интерфейсом или воспроизведением</b></summary>

Все Linux-пакеты (включая AppImage) берут системный `webkit2gtk-4.1`. Проверьте версию командой `pkg-config --modversion webkit2gtk-4.1` — если ниже **2.52**, обновите пакет средствами дистрибутива.
</details>

<details>
<summary><b>Linux: лаги на Wayland или проблемы на NVIDIA</b></summary>

Откройте **Настройки → Система → Отключить DMA-BUF рендер (совместимость)**. На AMD/Intel параметр по умолчанию выключен, на NVIDIA и в виртуальных машинах может помочь его включить.

То же самое через переменную окружения:
```bash
WEBKIT_DISABLE_DMABUF_RENDERER=0 ./yandex-music-genesis-linux-x86_64.AppImage
# или 1 для режима совместимости
```
</details>

<details>
<summary><b>Linux: нет звука или не играют треки</b></summary>

Проверьте, что установлены кодеки GStreamer:
- Debian / Ubuntu: `gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav`
- Fedora: `gstreamer1-plugins-good gstreamer1-plugins-bad-free gstreamer1-libav`
- Arch / CachyOS: `gst-plugins-good gst-plugins-bad gst-libav`
</details>

Если приложение не запускается после установки аддона, зажмите **`Ctrl+Shift+Alt+A`** при старте — откроется безопасный режим без сторонних расширений. Сообщить о баге можно в [Issues](https://github.com/YMGenesis-Team/Genesis-App/issues).

---

## Разработка аддонов

Аддоны пишутся на обычном JS/HTML/CSS без этапа сборки:

- Документация API: [`docs/ADDONS.md`](docs/ADDONS.md)
- Типы TypeScript: [`docs/genesis-addon.d.ts`](docs/genesis-addon.d.ts)
- Примеры: [`docs/addon-examples/`](docs/addon-examples/)

Официальные аддоны:
- [Genius](https://github.com/YMGenesis-Team/Genesis-GENIUS) — тексты с аннотациями и инфо о треках/альбомах/артистах.
- [Betterify](https://github.com/YMGenesis-Team/Genesis-Betterify) — Bento-макет и доп. настройки интерфейса на ПК.
- [OYD](https://github.com/YMGenesis-Team/Genesis-OYD) — оригинальные иконки и элементы дизайна Яндекс Музыки.

---

## Сборка из исходников

<details>
<summary><b>Показать команды и зависимости</b></summary>

Нужны **Node.js** (LTS), **Rust** (stable) и зависимости Tauri 2:
- **Windows:** Visual Studio C++ Build Tools, WebView2.
- **Linux:** `libwebkit2gtk-4.1-dev` (2.52+), `libayatana-appindicator3-dev`, `librsvg2-dev`, `libgtk-3-dev`, `libdbus-1-dev`, `libssl-dev`, `pkg-config`, `patchelf`, `rpm`, `desktop-file-utils` и плагины GStreamer.
- **Android:** Android SDK, NDK, Java 17+.

```bash
npm install
npm run tauri dev            # dev-режим (Desktop)
npm run tauri build          # сборка (Desktop)
npm run tauri:linux          # .AppImage, .deb, .rpm
npm run tauri:android:arm64  # Android APK
```

Проверки: `npm run typecheck`, `npm test`.
</details>

---

## Локализация

Поддерживаются русский и английский языки. Переводы сообщества ведутся через Crowdin ([`crowdin.yml`](crowdin.yml)), подробнее в [`docs/I18N.md`](docs/I18N.md).

---

## Благодарности

<a href="https://github.com/irltyro"><img src="https://wsrv.nl/?url=github.com/irltyro.png&w=44&h=44&fit=cover&mask=circle&output=png" width="20" height="20" align="absmiddle" alt="irltyro" /></a> <a href="https://github.com/irltyro"><b>@irltyro</b></a> - помощь в порте для Linux

---

## Отказ от ответственности и лицензия

Genesis — неофициальный клиент, не связанный с Яндексом. Для работы нужен собственный аккаунт Яндекс Музыки. Товарный знак «Яндекс Музыка» и аудиоконтент принадлежат их правообладателям.

Лицензия: **GPL-3.0** ([`LICENSE`](LICENSE)).

<div align="center">

<a href="https://ikuza.space"><img src="https://raw.githubusercontent.com/ikuza47/ikuza47/refs/heads/main/files/ikuza.space.logo.svg" alt="ikuza.space" style=" height: 56px; opacity: 0.12; transition: opacity 0.3s;"></a>

</div>
