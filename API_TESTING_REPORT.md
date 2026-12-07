# CampusConnect backend: API routes and Postman testing steps

Everything below works on two base URLs. Paths are identical on both.

| Use | Base URL |
|---|---|
| Through the gateway (recommended) | `http://localhost:8080` |
| Directly on a service (debugging) | `http://localhost:<port>` (ports in the table below) |

| Service | Direct port | Path prefix |
|---|---|---|
| api-gateway | 8080 | `/health`, `/health/services` |
| auth-service | 3000 | `/api/v1/auth`, `/api/v1/jwks` |
| user-service | 3001 | `/api/v1/profile` |
| carpool-service | 3002 | `/api/v1/carpool` |
| lost-and-found-service | 3003 | `/api/v1/lost-found` |
| collab-service | 3004 | `/api/v1/projects` |
| chat-service | 3005 | `/api/v1/chat` (Socket.IO path `/api/v1/chat/socket.io`) |

---

## 1. Start the stack

1. Start Docker Desktop.
2. From the repository root: `docker compose up --build`
3. Wait until every service logs `... running on port ...`.
4. Open `http://localhost:8080/health/services`. It must say `"status": "ok"` with all six services `"up": true`.

Useful extras:

- RabbitMQ dashboard: `http://localhost:15672` (guest / guest)
- Postgres: `localhost:5432`, databases `authdb`, `userdb`, `carpooldb`, `lostfounddb`, `chatdb`, `collabdb`
- Logs of one service: `docker compose logs -f chat-service`

## 2. Postman setup

1. Create an environment with two variables: `base` = `http://localhost:8080` and `token` (empty).
2. On the **signin** request, add this in the *Scripts → Post-response* tab so the token is saved automatically:
   ```js
   pm.environment.set("token", pm.response.json().accessToken);
   ```
3. On every protected request (or once on the collection): *Authorization → Bearer Token →* `{{token}}`.
4. Leave Postman's cookie jar on. The refresh token is an HttpOnly cookie that Postman stores and sends back by itself.

Things to know while testing:

- **The gateway checks the token first.** A protected route called on port 8080 without a valid token is answered `401` by the gateway and never reaches the service. Public through the gateway: everything under `/api/v1/auth`, `/api/v1/jwks`, every `/health` and `/ready`, and the Socket.IO handshake. The services still check the token themselves, so the direct ports behave the same.
- **The gateway has one global rate limit:** 300 requests per minute per user (per IP when there is no valid token). Over the limit you get `429` `{ "success": false, "message": "Too many requests, slow down" }` with a `Retry-After` header. Every answer carries a `RateLimit` header showing what is left. Health routes are not counted. Change it with `GATEWAY_RATE_LIMIT`; the direct ports are not affected by it.
- The access token lives **15 minutes**. When you get `401` with `"code": "TOKEN_EXPIRED"`, call `POST /api/v1/auth/refresh` (or sign in again).
- Signup, signin and resend-verification share a limit of **10 requests per 15 minutes per IP**. If you hit `429` while testing, add `RATE_LIMIT_DISABLED=true` to `auth-service/.env` and restart (only allowed outside production).
- Errors always look like `{ "success": false, "message": "..." }`.

---

## 3. All routes

🔒 = needs `Authorization: Bearer {{token}}`

### 3.1 Gateway

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | gateway is alive |
| GET | `/health/services` | status of every service behind the gateway |

What the gateway does to every other request, in order:

1. Reads the `Authorization: Bearer` token, if there is one, and checks it.
2. Counts the request against the rate limit (per user, or per IP without a valid token).
3. If the route is protected and the token is missing or bad: answers `401` itself.
4. Otherwise forwards the request, unchanged, to the service.

| Answer written by the gateway | Meaning |
|---|---|
| `401` `TOKEN_MISSING` / `TOKEN_INVALID` / `TOKEN_EXPIRED` | no usable access token on a protected route |
| `429` | over the global rate limit |
| `502` `<name> service is unavailable` | the service is down or still starting |
| `404` `Not found` | no service owns this path |

### 3.2 Auth — `/api/v1/auth`

| Method | Path | Body / query | Success |
|---|---|---|---|
| POST | `/api/v1/auth/signup` | JSON `{ "email", "username", "password" }` | `201` user created, verification email sent |
| GET | `/api/v1/auth/verify-email?token=<64 hex chars>` | token from the email link | `200` |
| POST | `/api/v1/auth/resend-verification` | JSON `{ "email" }` | `200` (same answer whether or not the account exists) |
| POST | `/api/v1/auth/signin` | JSON `{ "email", "password" }` | `200` `{ message, accessToken }` + `refreshToken` cookie |
| POST | `/api/v1/auth/refresh` | no body, uses the cookie | `200` `{ accessToken }` + new cookie |
| POST | `/api/v1/auth/logout` | no body, uses the cookie | `200` |
| GET | `/api/v1/jwks` | — | public keys used to verify tokens |
| GET | `/api/v1/auth/health`, `/api/v1/auth/ready` | — | `200` |

Rules: `username` 3–20 characters (letters, numbers, `_`). `password` 8–72 characters with a lowercase letter, an uppercase letter, a number and a special character.

Example signup body:

```json
{ "email": "alice@example.com", "username": "alice_01", "password": "Campus@1234" }
```

### 3.3 Profile — `/api/v1/profile`

| Method | Path | Body | Success |
|---|---|---|---|
| GET 🔒 | `/api/v1/profile/me` | — | `200` profile with `carpoolCount`, `projectCount`, `lostFoundCount` |
| PATCH 🔒 | `/api/v1/profile/me/photo` | `form-data`: `image` (file; JPEG/PNG/WebP, max 2 MB) | `200` |
| GET | `/api/v1/profile/health`, `/api/v1/profile/ready` | — | `200` |

The profile is created automatically a moment after the email is verified (it arrives as an event from the auth service).

### 3.4 Carpool — `/api/v1/carpool`

| Method | Path | Body / query | Success |
|---|---|---|---|
| POST 🔒 | `/api/v1/carpool` | JSON, see below | `201` |
| GET 🔒 | `/api/v1/carpool` | query: `from`, `to`, `date` (YYYY-MM-DD), `page`, `limit` (max 50) | `200` |
| GET 🔒 | `/api/v1/carpool/me` | query: `limit`, `cursor` | `200` `{ data, nextCursor }` |
| GET 🔒 | `/api/v1/carpool/:id` | — | `200` |
| DELETE 🔒 | `/api/v1/carpool/:id` | — | `200` (owner only; otherwise `404`) |
| GET | `/api/v1/carpool/health`, `/api/v1/carpool/ready` | — | `200` |

```json
{
  "fromLocation": "Main Gate",
  "toLocation": "Airport",
  "departureAt": "2026-12-20T09:30:00.000Z",
  "vehicleName": "Swift",
  "price": 250,
  "totalSeats": 3,
  "description": "Leaving sharp at 9:30"
}
```

`departureAt` must be in the future (and within 90 days). `price` 0–100000, `totalSeats` 1–8. Limit: 10 rides per hour per user.

### 3.5 Lost and found — `/api/v1/lost-found`

| Method | Path | Body / query | Success |
|---|---|---|---|
| POST 🔒 | `/api/v1/lost-found` | **form-data**, see below | `201` |
| GET 🔒 | `/api/v1/lost-found` | query: `search`, `type` (LOST/FOUND), `location`, `tag`, `date` (YYYY-MM-DD), `limit`, `cursor` | `200` `{ data, nextCursor }` |
| GET 🔒 | `/api/v1/lost-found/me` | query: `limit`, `cursor` | `200` |
| GET 🔒 | `/api/v1/lost-found/:id` | — | `200` |
| PATCH 🔒 | `/api/v1/lost-found/:id/resolve` | — | `200` item marked resolved |
| DELETE 🔒 | `/api/v1/lost-found/:id` | — | `200` |
| GET | `/api/v1/lost-found/health`, `/api/v1/lost-found/ready` | — | `200` |

Create uses *Body → form-data* (not JSON):

| Key | Type | Example |
|---|---|---|
| `itemName` | Text | `Black wallet` |
| `type` | Text | `LOST` or `FOUND` |
| `location` | Text | `Library` |
| `date` | Text | `2026-12-07` (not in the future, not older than a year) |
| `description` | Text, optional | `Has my ID card inside` |
| `tags` | Text, optional | `wallet,black` (max 5) |
| `image` | File, optional | JPEG/PNG/WebP, max 2 MB |

### 3.6 Projects (collab) — `/api/v1/projects`

| Method | Path | Body / query | Success |
|---|---|---|---|
| POST 🔒 | `/api/v1/projects` | JSON, see below | `201` |
| GET 🔒 | `/api/v1/projects` | query: `search`, `status`, `page`, `limit` (max 50) | `200` `{ projects, pagination }` |
| GET 🔒 | `/api/v1/projects/me` | query: `page`, `limit` | `200` |
| GET 🔒 | `/api/v1/projects/:id` | — | `200` |
| DELETE 🔒 | `/api/v1/projects/:id` | — | `200` (owner only; otherwise `404`) |
| GET | `/api/v1/projects/health`, `/api/v1/projects/ready` | — | `200` |

```json
{
  "title": "Campus map app",
  "description": "Indoor navigation for the campus",
  "status": "IDEA_VALIDATION",
  "isOpen": true,
  "teamSize": 3,
  "membersNeeded": 2,
  "techStack": ["react", "node"],
  "requiredSkills": ["figma"]
}
```

Only `title` (3–120 characters) is required. `status` is one of `IDEA_VALIDATION`, `BUILDING_MVP`, `COMPLETED`. Limit: 10 projects per hour per user.

### 3.7 Chat REST — `/api/v1/chat`

REST is for reading history and for moderation. **Sending** messages happens over the socket (section 5).

| Method | Path | Body / query | Success |
|---|---|---|---|
| GET 🔒 | `/api/v1/chat/conversations` | query: `limit` (max 50), `before` (ISO date) | `200` inbox with `unreadCount` |
| GET 🔒 | `/api/v1/chat/dm/:userId/messages` | query: `limit`, `cursor` (older), `since` (ISO date, catch-up) | `200` `{ data, nextCursor }` |
| GET 🔒 | `/api/v1/chat/public/messages` | query: `limit` (max 100), `cursor` | `200` |
| GET 🔒 | `/api/v1/chat/blocks` | — | `200` people I blocked |
| POST 🔒 | `/api/v1/chat/blocks/:userId` | — | `200` |
| DELETE 🔒 | `/api/v1/chat/blocks/:userId` | — | `200` |
| POST 🔒 | `/api/v1/chat/reports` | JSON `{ "scope": "DM" or "PUBLIC", "targetUserId", "messageId"?, "reason" }` | `201` |
| GET | `/api/v1/chat/health`, `/api/v1/chat/ready` | — | `200` |

`:userId` is the other person's user id (the `id` returned by signup, also `data.id` in `/profile/me`).

---

## 4. Step-by-step test run (REST)

Do these in order. You need **two accounts** (A and B) to test chat.

1. **Health**: `GET {{base}}/health/services` → `"status": "ok"`.
2. **Signup A**: `POST {{base}}/api/v1/auth/signup` → `201`. Note `user.id`.
3. **Verify A**: open the email, copy the `token` value from the link, then call
   `GET {{base}}/api/v1/auth/verify-email?token=<token>` → `200`.
   The link in the email points at the frontend (`CLIENT_URL/verify-email?token=...`), which is not running, so call the API yourself with the token. It is valid for 15 minutes; use `POST /resend-verification` for a new one.
4. **Signin A**: `POST {{base}}/api/v1/auth/signin` → `200`, `{{token}}` is saved by the script.
5. **Profile**: `GET {{base}}/api/v1/profile/me` → `200`, all counters `0`.
6. **Photo**: `PATCH {{base}}/api/v1/profile/me/photo` with form-data `image` → `200`.
7. **Carpool**: create (`POST /api/v1/carpool`), list, `/me`, get by id, delete.
8. **Lost and found**: create with form-data, list, `/me`, get by id, resolve, delete.
9. **Projects**: create, list with `?search=campus`, `/me`, get by id.
10. **Counters**: `GET /api/v1/profile/me` again. `carpoolCount`, `lostFoundCount` and `projectCount` go up after a create and down after a delete (give it a second or two: this travels through RabbitMQ).
11. **No token**: remove the Authorization header on any 🔒 route → `401` `TOKEN_MISSING` (answered by the gateway on port 8080, by the service on its own port).
    **Bad token**: send `Bearer abc` → `401` `TOKEN_INVALID`.
    **Rate limit headers**: look at the `RateLimit` response header on any request through the gateway; `remaining` goes down by one each time and resets every minute.
12. **Refresh**: `POST {{base}}/api/v1/auth/refresh` (no body) → new `accessToken`.
13. **Second account**: repeat steps 2–4 for user B (keep both tokens, for example as `tokenA` and `tokenB`).
14. **Chat REST** (after sending messages in section 5): conversations, DM history, public history, block, unblock, report.
15. **Logout**: `POST {{base}}/api/v1/auth/logout` → `200`; `refresh` afterwards → `401`.

---

## 5. Chat over Socket.IO

- URL: `http://localhost:8080` (or `http://localhost:3005` directly)
- Socket.IO path: `/api/v1/chat/socket.io`
- Transport: **websocket only** (no long-polling)
- Auth: the access token, as handshake auth `{ "token": "<accessToken>" }` or as header `Authorization: Bearer <accessToken>`
- The socket is dropped when the access token expires; reconnect with a fresh one.

### Events

| Direction | Event | Payload | Ack / data |
|---|---|---|---|
| client → server | `public:join` | none | `{ ok: true, data: { joined: true } }` |
| client → server | `public:leave` | none | `{ ok: true, data: { left: true } }` |
| client → server | `public:send` | `{ "text", "clientMsgId" }` | the saved message |
| client → server | `dm:send` | `{ "toUserId", "text", "clientMsgId", "ref"? }` | the saved message |
| client → server | `dm:read` | `{ "withUserId" }` | `{ readAt }` |
| server → client | `public:new` | a public message | to everyone who joined, except the sender |
| server → client | `dm:new` | a DM | to the recipient and the sender's other tabs |
| server → client | `dm:read` | `{ byUserId, readAt }` | to the other person |
| server → client | `chat:error` | `{ message }` | e.g. too many open connections |

- `clientMsgId`: any unique string of 8–64 letters, numbers, `-` or `_` (a UUID works). Sending the same id again returns the same message instead of creating a duplicate.
- `ref` (optional): `{ "type": "CARPOOL" | "LOST_FOUND" | "PROJECT", "id": "...", "title": "..." }`.
- A failed event answers `{ ok: false, error: { status, message } }` (400 validation, 403 blocked, 404 user not found, 429 too fast).
- The recipient of a DM must have verified their email (that is what makes them known to chat).

### Option A — Postman "Socket.IO" request

1. New → **Socket.IO**. URL `http://localhost:8080`.
2. Settings: client version **v4**, handshake path `/api/v1/chat/socket.io`.
3. Headers: `Authorization: Bearer <accessToken>`.
4. Events tab: listen to `public:new`, `dm:new`, `dm:read`, `chat:error`.
5. Connect, then send `public:join` (no argument) with *Ack* ticked, then `public:send` / `dm:send` with a JSON argument.

Not verified here: the server accepts the websocket transport only. If Postman's Socket.IO client tries long-polling first and cannot connect, use option B.

### Option B — Postman "WebSocket" request (verified)

This speaks the Socket.IO protocol by hand, so it needs no special client.

1. New → **WebSocket**. URL:
   `ws://localhost:8080/api/v1/chat/socket.io/?EIO=4&transport=websocket`
2. Connect. The server sends a message starting with `0{"sid":...`.
3. Send the handshake with your token:
   ```
   40{"token":"<accessToken>"}
   ```
   Answer `40{"sid":"..."}` = connected. `44{"message":"TOKEN_INVALID"}` (or `TOKEN_EXPIRED`) = refused.
4. Send events. Format: `42` + ack number + JSON array `[event, payload]`:
   ```
   420["public:join"]
   421["public:send",{"text":"hello campus","clientMsgId":"pub-msg-0001"}]
   422["dm:send",{"toUserId":"<user B id>","text":"hi","clientMsgId":"dm-msg-0001"}]
   423["dm:read",{"withUserId":"<user A id>"}]
   ```
   The ack comes back as `43<number>[{...}]`, for example `430[{"ok":true,"data":{"joined":true}}]`.
5. Incoming events look like `42["dm:new",{...}]`.
6. Keep-alive: about every 25 seconds the server sends `2`. Reply with `3` within 20 seconds, or the server closes the connection.

### Chat test run

1. Connect two sockets: one with A's token, one with B's.
2. Both: `public:join`. A: `public:send` → B receives `public:new`.
3. A: `dm:send` to B → B receives `dm:new`.
4. REST as B: `GET /api/v1/chat/conversations` → `unreadCount: 1`.
5. B: `dm:read` with A's id → A receives `dm:read`; the unread count is back to `0`.
6. REST as B: `POST /api/v1/chat/blocks/<A id>`; A sends another DM → ack `403`. Unblock with `DELETE`.
7. REST: `POST /api/v1/chat/reports` with the message id from step 3 → `201`.

---

## 6. If something does not start

| Symptom | Cause | Fix |
|---|---|---|
| A service restarts in a loop with `Error: P3005` (schema is not empty) or `P3009` (failed migration) | The Postgres volume has tables that were created before migrations existed | If the data does not matter: `docker compose down -v` then `docker compose up`. To keep the data: `docker compose run --rm --no-deps <service> pnpm prisma migrate resolve --applied <migration_name>` |
| Gateway answers `502 ... service is unavailable` | That service is down or still starting | `docker compose logs <service>`; check `/health/services` |
| `401 TOKEN_INVALID` on every service right after start | auth-service was not up yet when the keys were fetched | wait a few seconds and retry |
| `429` on signup / signin | 10 requests per 15 minutes (auth service's own limit) | `RATE_LIMIT_DISABLED=true` in `auth-service/.env`, restart |
| `429` `Too many requests, slow down` on everything | the gateway's global limit (300 per minute per user) | wait for `Retry-After` seconds; raise `GATEWAY_RATE_LIMIT`, or set `RATE_LIMIT_DISABLED=true` on the gateway for load tests (not allowed in production) |
| Gateway log: `redis unavailable, rate limit is not enforced` | Redis is down | requests keep working without the global limit; it resumes by itself when Redis is back |
| Gateway cannot find `auth-sdk` after pulling new code | the container kept its old `node_modules` volume | `docker compose up -d --build -V api-gateway` |
| Port 3000 already in use | the frontend dev server also defaults to 3000 | run the frontend on another port |

To create a new migration after changing a Prisma schema:

```
docker compose exec <service> pnpm prisma migrate dev --name <what_changed>
```
