# Alive Store & Live Avatar — Public API v1

Public, CORS-enabled REST API for consuming and publishing **Themes** and **Live Avatars** without exposing internal tokens, bot data, backups, or admin routes.

**Base URL:** `https://alive-bot-j126.onrender.com/api/v1` (or `http://localhost:3000/api/v1` when running locally)

---

## Endpoints

### 1. Health & Endpoint Directory
- `GET /api/v1/health` (or `GET /api/v1`)
  Returns `{ ok, apiVersion, themesCount, avatarsCount, totalCount, endpoints }`.

### 2. Themes
- `GET /api/v1/themes`
  Query parameters (all optional):
  - `type`: `theme` (themes only) | `liveavatar` (live avatars only) | omit for all
  - `q`: search text (matches `name`, `description`, `author`)
  - `author`: filter by author name
  - `offset`: pagination offset (default `0`)
  - `limit`: max items per page (up to `100`)
- `GET /api/v1/themes/:id` — Single item details
- `GET /api/v1/themes/:id/preview` — Preview image
- `GET /api/v1/themes/:id/download` — Full `.zip` package
- `GET /api/v1/themes/:id/assets/:path` — Individual asset file (supports HTTP `Range` for video)
- `POST /api/v1/themes?name=my_theme.zip` — Upload/publish a `.zip` package (raw binary body, max 50 MB, must contain valid `theme.json`)

### 3. Live Avatars
- `GET /api/v1/avatars`
  Supports `q`, `author`, `offset`, `limit`. Returns only packages that have a `liveavatar` widget, with resolved state URLs:
  ```json
  "liveAvatar": {
    "idleUrl": "/api/v1/avatars/<id>/assets/avatar_idle.png",
    "talkingUrl": "/api/v1/avatars/<id>/assets/avatar_talking.png",
    "blinkUrl": "/api/v1/avatars/<id>/assets/avatar_blink.png",
    "sensitivity": 50,
    "holdTimeMs": 180,
    "blinkEnabled": true,
    "transitionsEnabled": true,
    "manualPriority": true,
    "expressions": [
      { "slot": 1, "name": "Happy", "file": "avatar_expr1.png", "url": "/api/v1/avatars/<id>/assets/avatar_expr1.png" }
    ]
  }
  ```
- `GET /api/v1/avatars/:id` — Single Live Avatar details
- `GET /api/v1/avatars/:id/preview` — Preview image
- `GET /api/v1/avatars/:id/download` — Full `.zip` package
- `GET /api/v1/avatars/:id/assets/:path` — Individual asset file (PNG/WebP/GIF/etc.)
- `POST /api/v1/avatars?name=my_avatar.zip` — Upload/publish a Live Avatar `.zip` (requires a `liveavatar` widget inside `theme.json`)

---

## Quick Examples

### List Live Avatars (JavaScript / Fetch)
```js
const base = 'https://alive-bot-j126.onrender.com';
const res = await fetch(`${base}/api/v1/avatars`);
const data = await res.json();
for (const av of data.avatars) {
  console.log(av.name, base + av.liveAvatar.idleUrl);
}
```

### Upload a Theme or Live Avatar (curl)
```bash
curl -X POST "https://alive-bot-j126.onrender.com/api/v1/themes?name=my_theme.zip" \
  -H "Content-Type: application/zip" \
  --data-binary @my_theme.zip
```
