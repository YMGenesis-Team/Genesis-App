# Как помочь проекту

Спасибо, что хотите помочь **Genesis**!

## Способы поучаствовать
- **Баг-репорты и идеи** — открывайте [Issues](https://github.com/YMGenesis-Team/Genesis-App/issues) по готовым шаблонам.
- **Код (Pull Request)** — исправления багов, улучшения производительности и новые возможности.
- **Аддоны** — руководство и API лежат в [`docs/ADDONS.md`](docs/ADDONS.md).
- **Переводы** — локализация ведётся через Crowdin, подробности в [`docs/I18N.md`](docs/I18N.md).

## Куда отправлять Pull Request
- Все PR отправляйте в ветку **`dev`**, а не в `main` или `alpha`.
- В PR **не поднимайте версию приложения** и **не редактируйте `CHANGELOG.md`** — это делается при выпуске релиза.
- Один PR — одна понятная задача. Для крупных изменений лучше сначала обсудить идею в Issue.

## Локальный запуск и проверки

```bash
npm install
npm run tauri dev
```

Перед отправкой PR убедитесь, что проходят проверки:

```bash
npm run typecheck
npm test
cargo check --manifest-path src-tauri/Cargo.toml   # если меняли код на Rust
```

## Формат коммитов
Используйте [Conventional Commits](https://www.conventionalcommits.org/):
- `feat:` — новая возможность
- `fix:` — исправление бага
- `perf:` — оптимизация
- `docs:` — документация
- `chore:` — прочие служебные изменения
