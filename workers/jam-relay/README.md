# Genesis Jam Relay (Cloudflare Workers + Durable Objects)

Лёгкий WebSocket relay-сервер для совместного прослушивания (Jam-комнат) в **Yandex Music Genesis**.

## Деплой за 1 минуту

```bash
cd workers/jam-relay
npm install
npx wrangler login
npx wrangler deploy
```

После деплоя Cloudflare выдаст URL вида:

```
https://genesis-jam-relay.<your-subdomain>.workers.dev
```

Вставьте этот URL в окно **Совместное прослушивание (Jam)** внутри Genesis (меню **Устройства → Jam**).

## Маршруты

- `GET /health` — проверка доступности (`{ ok: true }`)
- `GET /ws/<ROOM_CODE>` — WebSocket-подключение к комнате (`Durable Object`)
