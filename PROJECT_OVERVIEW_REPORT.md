# CampusConnect backend: how it works, how data flows, how to test it

CampusConnect is a campus app where students sign up with their email, then share rides (carpool), post lost and found items, find teammates for projects, and chat with each other.

The backend is a set of small services. Each service owns one feature and one database. A gateway sits in front so a client only needs one address. This report explains each part, follows the data through the system, and ends with how to test it.

For the complete list of routes and request bodies, see [API_TESTING_REPORT.md](API_TESTING_REPORT.md).

---

## 1. The big picture

```
                         Postman / frontend
                                │
                                ▼
                     ┌──────────────────────┐
                     │  api-gateway  :8080  │   checks token, rate limit, then forwards (HTTP + WebSocket)
                     └──────────┬───────────┘
        ┌───────────┬───────────┼────────────┬─────────────┬────────────┐
        ▼           ▼           ▼            ▼             ▼            ▼
   auth :3000   user :3001  carpool :3002  lost-found   collab :3004  chat :3005
                                            :3003                    (REST + Socket.IO)
        │           │           │            │             │            │
     authdb      userdb     carpooldb    lostfounddb    collabdb      chatdb      ← one Postgres server,
        │           │           │            │             │            │           one database each
        └───────────┴───────────┴─────┬──────┴─────────────┴────────────┘
                                      ▼
                          RabbitMQ (exchange: campusconnect.events)
                     services tell each other what happened, as events
```

| Part | Port | Path prefix | What it is responsible for |
|---|---|---|---|
| api-gateway | 8080 | everything | One entry point. Checks the access token, applies one global rate limit, then forwards each request to the right service. No database, no business logic. |
| auth-service | 3000 | `/api/v1/auth`, `/api/v1/jwks` | Accounts, passwords, email verification, login tokens. |
| user-service | 3001 | `/api/v1/profile` | The public profile: bio, photo, and counters of what the user has posted. |
| carpool-service | 3002 | `/api/v1/carpool` | Rides offered by students. |
| lost-and-found-service | 3003 | `/api/v1/lost-found` | Lost and found posts, with an optional photo. |
| collab-service | 3004 | `/api/v1/projects` | Project posts looking for teammates. Folder: `project-collabration-service`. |
| chat-service | 3005 | `/api/v1/chat` | Private messages between two users and one public campus room. |
| Postgres | 5432 | — | Storage. One database per service; services never read each other's database. |
| RabbitMQ | 5672 (dashboard 15672) | — | Message broker. Carries events between services. |
| Redis | 6379 | — | Holds the gateway's rate-limit counters, so several gateway copies count together. |

Three shared packages live next to the services:

| Package | Used for |
|---|---|
| `auth-sdk` | Checking the access token on a request or a socket. The gateway and every service except auth use it. |
| `events-sdk` | Connecting to RabbitMQ, publishing events, consuming them with retries. |
| `cloudinary-sdk` | Uploading and deleting images (profile photos, lost and found photos). |

---

## 2. Three ideas the whole backend is built on

### 2.1 The gateway is the door: check, limit, forward

Every request through port 8080 goes through three steps before it is forwarded:

1. **Who is calling?** If there is a `Bearer` token, the gateway verifies it (same `auth-sdk` check the services use).
2. **Rate limit.** One generous limit for the whole API: 300 requests per minute per user, or per IP when there is no valid token. Counters are kept in Redis. If Redis is down the limit is switched off until it is back, so Redis trouble cannot take the API down.
3. **Protected route without a valid token?** The gateway answers `401` itself and the service is never reached. Public routes pass: everything under `/api/v1/auth`, `/api/v1/jwks`, health checks and the Socket.IO handshake.

Why check the token in two places? The gateway check is an early filter: junk traffic is stopped at the door. The services keep their own check so that each one is safe even when called directly on its own port, and so that nothing depends on a header the gateway would have to add. The specific limits ("10 rides per hour", "10 sign-in attempts per 15 minutes") also stay in the services, because they are business rules of that feature.

After those steps the request is forwarded unchanged. A request to `http://localhost:8080/api/v1/carpool/123` is sent, unchanged, to `http://carpool-service:3002/api/v1/carpool/123`. The path is the same on both sides, so anything that works through the gateway also works on the service's own port. This is useful when debugging: if a call fails on 8080, try the direct port to see whether the gateway or the service is the problem.

The gateway does not read the request body. If a service is down, the gateway answers `502` with a JSON message instead of hanging.

In production a load balancer (or nginx) would sit in front of the gateway for HTTPS and to spread traffic over several gateway copies. Nothing in the code changes for that; set `TRUST_PROXY=1` on the gateway so it reads the real client IP from the load balancer.

WebSocket connections are forwarded for chat only (`/api/v1/chat/socket.io`). The gateway does not check sockets; the chat service does (section 4.4).

### 2.2 Login is checked with a signed token, not by asking the auth service

1. The auth service holds a **private key** (`secrets/private_key.pem`). At sign-in it signs an **access token** (a JWT) containing `userId`, `email` and `username`. It is valid for 15 minutes.
2. The auth service publishes the matching **public key** at `/api/v1/jwks`.
3. Every other service uses `auth-sdk`, which downloads that public key once, caches it, and uses it to check the signature on each incoming token.

So a normal request never calls the auth service. The gateway and the carpool service can each verify a token by themselves. If the auth service is briefly down, the others keep working with the cached key.

The client also gets a **refresh token** as an HttpOnly cookie (7 days). `POST /api/v1/auth/refresh` exchanges it for a new access token and a new refresh token. Each refresh token works once; if an old one is used again, every session of that user is ended, because that pattern looks like a stolen token.

### 2.3 Services talk through events, and events are never lost

Services do not call each other over HTTP. When something happens that others care about, the service publishes an **event** to RabbitMQ, and whoever is interested receives a copy.

The risk with events is losing one: the ride is saved, then the service crashes before telling anyone. To prevent this, the services use the **outbox pattern**:

1. In the same database transaction that saves the ride, the service also saves a row in its own `OutboxEvent` table. Both are saved, or neither.
2. A small background loop (the **relay**, running about every second) reads unsent rows, publishes them to RabbitMQ, and marks them as sent.
3. If RabbitMQ is down, the rows wait and are sent later.

On the receiving side, an event can arrive twice (for example after a retry). The user service keeps a `ProcessedEvent` table with the id of every event it has handled, so a repeated event is ignored. A handler that fails is retried up to 5 times with a delay; after that the message is moved to a dead-letter queue, where it stays for inspection instead of being lost.

---

## 3. The events

| Event (routing key) | Published by | When | Received by | What the receiver does |
|---|---|---|---|---|
| `auth.email_verification` | auth | after signup or resend | auth (email queue) | sends the verification email through Brevo |
| `auth.user_email_verified` | auth | email verified | user | creates the profile row |
| | | | chat | creates the chat user (so others can message them) |
| `carpool.ride_created` / `carpool.ride_deleted` | carpool | ride posted / deleted | user | `carpoolCount` +1 / −1 |
| `lost_found.created` / `lost_found.deleted` | lost-and-found | item posted / deleted | user | `lostFoundCount` +1 / −1 |
| `project.created` / `project.deleted` | collab | project posted / deleted | user | `projectCount` +1 / −1 |

Every event has the same envelope: `{ eventId, occurredAt, data }`. For posts, `data` is `{ userId, entityId }`.

---

## 4. Data workflows, step by step

### 4.1 Signup to first login

```
Client            auth-service              RabbitMQ          user-service     chat-service
  │  POST /signup      │                        │                   │               │
  │───────────────────▶│ save User (unverified) │                   │               │
  │                    │ publish email event ──▶│                   │               │
  │◀── 201 ────────────│                        │                   │               │
  │                    │◀── email event ────────│                   │               │
  │                    │ send email (Brevo)     │                   │               │
  │  GET /verify-email?token=…                  │                   │               │
  │───────────────────▶│ mark verified          │                   │               │
  │                    │ + OutboxEvent (same tx)│                   │               │
  │◀── 200 ────────────│ relay publishes ──────▶│── user verified ─▶│ create profile│
  │                    │                        │── user verified ──────────────────▶ create chat user
  │  POST /signin      │                        │                   │               │
  │───────────────────▶│ check password         │                   │               │
  │◀── accessToken + refresh cookie             │                   │               │
```

Details worth knowing:

- The password is stored as a bcrypt hash. The verification token is stored hashed too, and expires after 15 minutes.
- An account that is never verified is deleted after 24 hours, which frees the email and username.
- Sign-in is refused (`403`) until the email is verified.
- The profile and the chat user appear a moment **after** verification, because they travel as an event. In practice this takes well under a second.

**Life of the outbox row written at verification**

1. Verification saves two things in one transaction: the user becomes verified, and an `OutboxEvent` row is inserted with the user's id, email and username.
2. The relay (every second) publishes the row to RabbitMQ and stamps `publishedAt`. If RabbitMQ is down it records the error and tries again on the next round, up to 10 attempts.
3. The hourly cleanup deletes published rows older than 24 hours. So the row is a short-lived delivery record, not a second copy of the user.
4. A row that failed 10 times is kept, unpublished, so the event is never silently lost. It needs a person to look at it (reset `attempts` to 0 to retry).

The signup email is the one event that does **not** use the outbox: it is published directly. If RabbitMQ is down at that moment the signup still succeeds and the user asks for the email again with resend-verification. A late email would be useless anyway, because the token expires in 15 minutes.

### 4.2 An authenticated request (example: post a ride)

1. Client sends `POST /api/v1/carpool` with `Authorization: Bearer <accessToken>` to the gateway.
2. Gateway verifies the token, counts the request against the user's rate limit, and forwards it to the carpool service. A missing or bad token gets `401` here and goes no further.
3. In the carpool service, `authenticate` (from `auth-sdk`) checks the token signature again with the cached public key and puts the user on the request.
4. The rate limiter checks how many rides this user posted in the last hour.
5. The validator checks the body. Unknown fields are dropped, so a client cannot set `userId` or `status` itself.
6. One transaction saves the `Ride` and an `OutboxEvent` (`carpool.ride_created`).
7. The client gets `201` with the ride.
8. Within about a second the relay publishes the event; the user service receives it and raises `carpoolCount` on the owner's profile.

Lost and found and projects follow exactly the same steps. Deleting works the same way in reverse (the counter goes down, never below zero).

### 4.3 Posting a lost or found item with a photo

1. The request is `multipart/form-data`. The gateway streams it through untouched.
2. The service checks the declared file type, then the real bytes of the file (JPEG, PNG or WebP, up to 2 MB).
3. The image is uploaded to Cloudinary **before** the database transaction starts.
4. The item and its event are saved in one transaction. If that fails, the uploaded image is removed again so nothing is left orphaned.

Profile photos (`PATCH /api/v1/profile/me/photo`) use the same image checks.

### 4.4 Chat

Chat has two channels: **REST** for reading history and for moderation, and **Socket.IO** for sending messages and receiving them live.

```
User A (socket)        chat-service              chatdb           User B (socket)
   │ connect + token       │                        │                  │
   │──────────────────────▶│ verify token (auth-sdk)│                  │
   │                       │ join room "user:A"     │                  │
   │ dm:send {toUserId:B}  │                        │                  │
   │──────────────────────▶│ B exists? blocked?     │                  │
   │                       │ get or create the      │                  │
   │                       │ conversation, save msg▶│                  │
   │◀── ack (saved message)│                        │                  │
   │                       │── dm:new ─────────────────────────────────▶│  (every tab/device of B)
```

- **Connection**: the socket must present a valid access token in the handshake. When the token expires the server closes the socket and the client reconnects with a fresh one. A user can have at most 5 sockets open.
- **Private messages**: there is exactly one conversation per pair of users. A message is saved first and announced after, so nobody is told about a message that failed to save.
- **No duplicates**: the client sends a `clientMsgId` with each message. If the same id arrives again (a retry on a bad connection), the saved message is returned and nothing new is created.
- **Unread counts**: each participant has a `lastReadAt` time. `dm:read` moves it to now; unread = messages from the other person after that time.
- **About something**: a message can carry a reference (`CARPOOL`, `LOST_FOUND` or `PROJECT` plus an id and title), for "I am writing about your ride".
- **Public room**: one room for the whole campus. Only sockets that sent `public:join` receive its messages. Public messages are deleted after 3 days.
- **Blocking**: if either user blocked the other, private messages between them are refused (`403`).
- **Reports**: a report stores a copy of the message text, so the evidence survives the 3-day cleanup.
- **Rate limits**: each socket event has its own limit per user (for example 20 private messages per 10 seconds).

---

## 5. What each database holds

| Database | Tables | Notes |
|---|---|---|
| `authdb` | `User`, `Session`, `OutboxEvent` | `User` has the password hash. `Session` has one row per active refresh token (hashed). |
| `userdb` | `User`, `ProcessedEvent` | Same user id as auth. Holds bio, photo URL and the three counters. |
| `carpooldb` | `Ride`, `OutboxEvent` | |
| `lostfounddb` | `LostAndFound`, `OutboxEvent` | Status `OPEN` or `RESOLVED`. |
| `collabdb` | `Project`, `OutboxEvent` | |
| `chatdb` | `ChatUser`, `Conversation`, `Participant`, `Message`, `PublicMessage`, `Block`, `Report` | `ChatUser` is a small local copy (id and username only). |

The same `userId` (created by auth) is used everywhere. It is copied between services through events, never through a shared table.

Background cleanup jobs run hourly in each service: expired sessions and unverified accounts (auth), old processed-event markers (user), already-published outbox rows (all), old public messages (chat).

---

## 6. How it runs

`docker compose up --build` starts everything. Two files are combined automatically:

- `docker-compose.yml`: the seven application services, their ports and healthchecks.
- `docker-compose.override.yml`: Postgres, RabbitMQ and Redis, plus development settings (source code mounted into the containers, automatic reload on save).

Start-up order for each service:

1. Wait until Postgres, RabbitMQ and Redis are healthy.
2. `prisma generate` (build the database client).
3. `prisma migrate deploy` (create or update the tables from `prisma/migrations`).
4. Start the server, connect to RabbitMQ, start consumers and background jobs.

The first time Postgres starts with an empty volume, `docker/postgres/init.sql` creates the six databases.

Configuration comes from each service's `.env` (secrets such as the Brevo and Cloudinary keys) and from Compose (ports, database URLs, RabbitMQ URL). Compose values win, so the ports always match the table above.

Gateway settings: `GATEWAY_RATE_LIMIT` (requests per minute, default 300), `REDIS_URL` (set by Compose; without it the counters are kept in memory, which is only right for a single gateway copy), `TRUST_PROXY` (0 when clients reach the gateway directly, 1 behind one load balancer).

CORS is the same in every service (`src/config/cors.ts`): outside production any browser origin is accepted; in production only the origins listed in `CORS_ORIGINS`. Postman and curl are never affected by CORS. Answers the gateway writes itself (401, 429, 502) carry the same CORS headers, so a browser sees the real status.

---

## 7. How to test it

### 7.1 Is everything up?

1. `docker compose up --build`
2. `GET http://localhost:8080/health/services` must return `"status": "ok"` with six services `"up": true`.
3. `docker compose ps` shows every container as `healthy`.

### 7.2 Walk through the product once (Postman)

The exact requests, bodies and Postman setup are in [API_TESTING_REPORT.md](API_TESTING_REPORT.md), section 4. In short:

1. Sign up user A → take the token from the verification email → call `verify-email` → sign in.
2. `GET /api/v1/profile/me` → the profile exists and the counters are 0.
3. Create a ride, a lost and found item and a project.
4. `GET /api/v1/profile/me` again → each counter is 1. Delete one → its counter returns to 0.
5. Create user B the same way.
6. Open two sockets (A and B), send a public message and a private message, mark it read.
7. Read the history over REST, then try block, unblock and report.
8. Refresh the token, then log out.

### 7.3 Watch the data move

These checks show the workflows from section 4 actually happening.

| What to check | How |
|---|---|
| Events being published and consumed | RabbitMQ dashboard `http://localhost:15672` (guest / guest) → *Queues*. Message rates move when you create or delete something. |
| An event waiting in the outbox | `docker exec campus-postgres psql -U Chaitanya -d carpooldb -c 'select "routingKey", "publishedAt" from "OutboxEvent" order by "createdAt" desc limit 5'` |
| A profile created by an event | `docker compose logs user-service` shows `User profile ensured for <id>` right after `verify-email`. |
| Counters | `GET /api/v1/profile/me` before and after a create or delete. |
| Failed events | Queues ending in `.dlq` on the RabbitMQ dashboard should stay at 0. |
| Service logs | `docker compose logs -f <service>` |

### 7.4 Check the safety behaviour

| Test | Expected |
|---|---|
| Call a protected route without a token | `401`, code `TOKEN_MISSING` (from the gateway on 8080, from the service on its own port) |
| Send more than 300 requests in a minute with one token | `429` with `Retry-After`; a second user is not affected |
| Stop Redis (`docker compose stop redis`) | requests keep working, without the global limit, until Redis is back |
| Use an access token older than 15 minutes | `401`, code `TOKEN_EXPIRED` |
| Sign in before verifying the email | `403` |
| Delete someone else's ride, item or project | `404` (same answer as "does not exist", so ids cannot be probed) |
| Send `userId` in a create body | ignored; the owner is always taken from the token |
| Send the same `clientMsgId` twice in chat | the same message comes back, no duplicate |
| Message a user who blocked you | ack with `403` |
| Use a refresh token a second time | `401`, and all sessions of that user end |
| Stop one service (`docker compose stop carpool-service`) | gateway answers `502` for that prefix; everything else keeps working |
| Stop the user service, create a ride, then start the user service again | `carpoolCount` catches up once it is back (the event waited in the queue) |

### 7.5 What has already been verified

- All seven projects compile with TypeScript.
- All six services and the gateway start from their production builds and in development mode.
- A scripted run through the gateway passed 32 checks: every service's REST routes, project events updating the profile counter, a CORS preflight, and the full Socket.IO chat flow (public room, private message, retry without duplicate, read receipt, block, report).
- Migrations apply cleanly to empty databases for all six services.
- On this machine the Compose stack is running with all services healthy.
- The gateway's door was tested in that running stack (19 checks): public routes pass without a token; missing, invalid and expired tokens are stopped at the gateway with the right code and CORS headers; a valid token reaches all four feature services; sockets still connect; one user is limited after 300 requests in a minute while a second user is not; and requests keep flowing when Redis is stopped.

Not yet tested: sign-up with a real email end to end (it sends a real email through Brevo), image uploads to Cloudinary, and the Socket.IO request type inside Postman (the raw WebSocket method in the testing report is the one that was verified).

---

## 8. Known limits

- The frontend is not part of this work. The verification email links to the frontend, so during backend testing the token has to be copied into the API call by hand.
- Chat keeps socket rate limits and connection counts in the memory of one process. Running several chat replicas would need Redis for these and for delivering messages across replicas. (The gateway already uses Redis and can run as several copies.)
- The gateway's rate limit does not cover WebSocket messages; chat has its own per-event limits.
- Port 3000 is used by the auth service and is also the default of the frontend dev server; run the frontend on another port.
- The profile has no "update bio" route yet (only read and photo upload).

---

## 9. Tech stack

| Area | Choice |
|---|---|
| Language and runtime | TypeScript on Node.js 22 |
| Web framework | Express 5 |
| Database | PostgreSQL 15, one database per service, accessed with Prisma 7 |
| Messaging | RabbitMQ (topic exchange, retry queues, dead-letter queues) |
| Real time | Socket.IO 4 (websocket transport only) |
| Cache / counters | Redis 7 (gateway rate limit) |
| Auth | JWT signed with RS256, public keys published as JWKS; bcrypt for passwords |
| Validation | Zod on every body, query and URL parameter |
| Gateway | Express + http-proxy-middleware |
| Email and images | Brevo (email), Cloudinary (images) |
| Packaging | Docker, Docker Compose, pnpm |

## 10. Security measures in one place

| Risk | What the code does |
|---|---|
| Stolen database | Passwords are bcrypt hashes (cost 12). Refresh tokens and verification tokens are stored only as SHA-256 hashes. |
| Forged tokens | Access tokens are signed with a private key that only the auth service has. Everyone else verifies with the public key, and only accepts RS256. |
| Stolen refresh token | Each refresh token works once (rotation). Reuse of an old one ends every session of that user. The cookie is HttpOnly, `sameSite: strict`, and HTTPS-only in production. |
| Finding out who has an account | Sign-in gives the same answer and takes the same time whether or not the email exists. Resend-verification always gives the same answer. |
| Acting as another user | The owner of a ride, item, project or message always comes from the verified token, never from the request body. Unknown body fields are dropped. |
| Guessing other people's ids | Deleting something that is not yours answers `404`, the same as "does not exist". |
| Floods and brute force | Gateway: 300 requests per minute per user. Auth: 10 attempts per 15 minutes. Posting: 10 per hour per user. Chat: per-event limits and at most 5 sockets per user. |
| Bad uploads | File type is checked from the real bytes, not the declared type; 2 MB limit; images are stored on Cloudinary, not on the server. |
| Bad input | Zod validation on every route; JSON bodies limited to 10 KB; `helmet` security headers. |
| Cross-site requests | CORS allow-list in production; socket auth uses a token in the handshake, not a cookie. |

## 11. Design decisions and their trade-offs

| Decision | Why | What it costs |
|---|---|---|
| Separate services instead of one application | Each feature can be changed, deployed and scaled alone; a crash in chat does not stop carpool. | More moving parts: a broker, a gateway, six databases to migrate. For a small team a single application would be simpler. |
| One database per service | No service can break another by changing a table; ownership of data is clear. | No joins across services. Data that two services need (username) is copied through events. |
| Events through RabbitMQ instead of HTTP calls between services | The sender does not wait for, or depend on, the receiver being up. | Data is consistent a moment later, not instantly (the profile counter updates about a second after a post). |
| Outbox pattern | A database write and its event can never get out of step, even if the service or RabbitMQ crashes. | One extra table and a background loop per service; events are delivered at least once, so receivers must handle duplicates. |
| Receivers remember processed event ids | Makes "at least once" delivery safe: a repeated event changes nothing. | A table that has to be cleaned up (done hourly). |
| Token verified by each service with a public key | No network call to the auth service per request; services keep working if auth is briefly down. | A token cannot be cancelled before it expires, which is why it only lives 15 minutes. |
| Token checked at the gateway **and** in the service | The gateway stops junk early; each service is still safe on its own. | The signature is verified twice per request (cheap: a local check). |
| Global limit at the gateway, business limits in services | The gateway protects everything; the service knows what "10 rides per hour" means. | Limits live in two places. |
| Chat sends over sockets, reads history over REST | Sending needs to be live; history is ordinary paginated data that is easier to cache and test over HTTP. | Two interfaces to maintain. |
| Client-generated message id (`clientMsgId`) | A retry on a bad connection cannot create a duplicate message. | The client has to generate and keep the id. |
| Websocket-only transport | No sticky sessions needed at the load balancer. | Clients on networks that block WebSockets cannot connect. |

## 12. How it would run in production

```
Browser → load balancer / nginx (HTTPS) → api-gateway → services → managed Postgres, RabbitMQ, Redis
```

- **Load balancer or nginx**: holds the HTTPS certificate and spreads traffic over gateway copies. It knows nothing about the application.
- **api-gateway**: knows the API. Checks tokens, applies the rate limit, routes by path. Set `TRUST_PROXY=1` behind the load balancer.
- **Services**: only reachable on the private network. Each applies its migrations on start, then runs the compiled build.
- **Postgres**: a managed instance with the six databases, automatic backups, and `sslmode=require` in each `DATABASE_URL`. Running the production database in a container on one server risks losing data with that server.
- **Development is unchanged**: everything in Docker Compose.

What can run as several copies today: the gateway (counters are in Redis) and every REST service (they keep no state in memory; the outbox relay uses row locks so copies do not send the same event twice). Chat needs the Socket.IO Redis adapter first.

## 13. For interviews

### The 60-second explanation

"CampusConnect is a campus platform: carpooling, lost and found, project teams and chat. I built the backend as six Node.js and TypeScript services behind an API gateway. Each service owns its own Postgres database. The gateway verifies the JWT, applies a Redis-backed rate limit and routes the request. Services never call each other directly; they publish events to RabbitMQ. To make sure an event is never lost, every write that matters uses the outbox pattern: the data and the event are saved in one transaction and a relay publishes it afterwards. Receivers are idempotent, so a repeated event is harmless. Chat uses Socket.IO for live messages and REST for history. Everything runs with Docker Compose, and migrations are applied automatically on start."

### Questions you are likely to get

**Why microservices for a project this size?**
Honest answer: a single application would have been simpler. I chose services to learn and demonstrate the patterns that matter at scale (service boundaries, async messaging, independent data). The boundaries follow real features, so each one could be owned and scaled separately.

**What happens if RabbitMQ goes down?**
Requests still succeed. The event stays in the service's outbox table and the relay sends it when RabbitMQ is back. Nothing is lost; counters just update later.

**What happens if a receiver is down?**
The message waits in its queue. When the service returns it processes the backlog. A handler that keeps failing is retried 5 times with a delay, then moved to a dead-letter queue for inspection.

**How do you avoid processing an event twice?**
The outbox row id is the event id. The user service inserts that id into a `ProcessedEvent` table in the same transaction as the work; if the insert finds the id already there, the work is skipped.

**Why the outbox instead of just publishing after saving?**
Between "saved" and "published" the process can crash, or RabbitMQ can be unreachable. Then the data exists and nobody was told. Saving both in one transaction removes that gap.

**How does a service know a token is valid without calling auth?**
The auth service signs with a private key and publishes the public key at a JWKS endpoint. The SDK caches that key and verifies the signature locally. It also keeps the last good key, so a short auth outage does not log everyone out.

**How do you log a user out if tokens cannot be cancelled?**
Logout deletes the refresh-token session, so no new access token can be issued. The current access token dies within 15 minutes. The SDK has a hook for a denylist if instant cancellation were needed.

**Why check the token in both the gateway and the services?**
Defence in depth. The gateway filters early; the services do not have to trust the network or a header added by the gateway.

**How does data stay consistent across databases without transactions?**
It is eventually consistent. Each service is correct within its own database immediately; other services catch up through events, usually within a second. The design accepts that a profile counter may be briefly behind.

**How would you scale chat?**
Add the Socket.IO Redis adapter so a message sent on one copy reaches sockets on another, and move the per-user socket limits to Redis. Because the transport is websocket-only, no sticky sessions are needed.

**How do you prevent duplicate chat messages?**
The client sends a `clientMsgId`. There is a unique index on conversation, sender and that id, so a retry returns the already-saved message.

**What would you improve next?**
Automated tests and a CI pipeline, metrics and dashboards (Prometheus and Grafana), alerting on stuck outbox rows and dead-letter queues, the chat Redis adapter, and running migrations as a separate deploy step.

### Numbers worth remembering

| Thing | Value |
|---|---|
| Access token lifetime | 15 minutes |
| Refresh token lifetime | 7 days, single use |
| Verification token lifetime | 15 minutes |
| Gateway rate limit | 300 requests per minute per user |
| Auth attempts | 10 per 15 minutes |
| Event retries before dead-letter | 5 |
| Outbox publish attempts | 10 |
| Public chat messages kept | 3 days |
| Sockets per user | 5 |
