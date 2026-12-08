# CampusConnect

A campus app where students sign up with their college email, then share rides, post lost and found items, find teammates for projects, and chat with each other.

This repository holds the backend: six small services behind one API gateway, with Postgres, RabbitMQ and Redis. It runs entirely inside Docker, so it behaves the same on Windows, macOS and Linux. You do not need Node, pnpm, Postgres or RabbitMQ installed on your machine.

| Service | Port | Path |
|---|---|---|
| api-gateway (use this one) | 8080 | everything below, plus `/health/services` |
| auth-service | 3000 | `/api/v1/auth`, `/api/v1/jwks` |
| user-service | 3001 | `/api/v1/profile` |
| carpool-service | 3002 | `/api/v1/carpool` |
| lost-and-found-service | 3003 | `/api/v1/lost-found` |
| collab-service | 3004 | `/api/v1/projects` |
| chat-service | 3005 | `/api/v1/chat` (Socket.IO at `/api/v1/chat/socket.io`) |

More documentation:

- [PROJECT_OVERVIEW_REPORT.md](PROJECT_OVERVIEW_REPORT.md): how the backend works and how data flows between the services
- [API_TESTING_REPORT.md](API_TESTING_REPORT.md): every route, with request bodies and Postman steps

# Setup

Two things are **not** in the repository on purpose, because they are secrets. A fresh clone will not start until you create them (steps 3 and 4):

- the `.env` file of each service (API keys and similar)
- the `secrets/` folder with the key pair that signs login tokens

## 1. Install

- **Docker Desktop** (on Windows, keep the default "Use WSL 2 based engine"). Start it and wait until it says it is running.
- **Git**.

## 2. Clone

```
git clone <your repository URL>
cd CampusConnect
```

Line endings are handled for you: `.gitattributes` makes Git check every file out with Unix line endings, which the Linux containers need.

## 3. Create the `.env` files

Each service has a `.env.example`. Copy it to `.env` in the same folder and fill in the empty values.

PowerShell:

```powershell
foreach ($d in "auth-service","User-service","carpool-service","lost-and-found-service","chat-service","project-collabration-service","api-gateway") {
  Copy-Item "$d/.env.example" "$d/.env"
}
```

Git Bash, macOS or Linux:

```bash
for d in auth-service User-service carpool-service lost-and-found-service chat-service project-collabration-service api-gateway; do
  cp "$d/.env.example" "$d/.env"
done
```

Values you must fill in (the services refuse to start while they are empty):

| File | Variables | Where they come from |
|---|---|---|
| `auth-service/.env` | `EMAIL_SECRET`, `BREVO_API_KEY`, `MAIL_FROM_NAME`, `MAIL_FROM_EMAIL` | your Brevo account (sends the verification email) |
| `User-service/.env` | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | your Cloudinary account (profile photos) |
| `lost-and-found-service/.env` | the same three Cloudinary values | Cloudinary (item photos) |

Everything else can stay as it is. Ports, database addresses and the RabbitMQ address are set by Docker Compose and override whatever the `.env` says.

Easiest way to move to a second machine of your own: copy your existing `.env` files and the `secrets/` folder over privately (never through Git), and skip to step 5.

## 4. Create the token signing keys

Run these two commands from the repository root. They use Docker, so nothing else has to be installed.

PowerShell:

```powershell
mkdir secrets
docker run --rm -v "${PWD}/secrets:/keys" alpine/openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /keys/private_key.pem
docker run --rm -v "${PWD}/secrets:/keys" alpine/openssl rsa -in /keys/private_key.pem -RSAPublicKey_out -out /keys/public_key.pem
```

Git Bash, macOS or Linux:

```bash
mkdir secrets
docker run --rm -v "$PWD/secrets:/keys" alpine/openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /keys/private_key.pem
docker run --rm -v "$PWD/secrets:/keys" alpine/openssl rsa -in /keys/private_key.pem -RSAPublicKey_out -out /keys/public_key.pem
```

You should now have `secrets/private_key.pem` and `secrets/public_key.pem`. A new key pair means tokens issued on another machine are not valid here; users simply sign in again.

## 5. Start

```
docker compose up --build
```

The first run downloads images and installs dependencies, so it takes several minutes. On an empty machine the databases are created and all tables are set up automatically.

Check: open `http://localhost:8080/health/services`. It must show `"status": "ok"`.

Then follow [API_TESTING_REPORT.md](API_TESTING_REPORT.md) to try the API.

## Notes for Windows

| Topic | What to know |
|---|---|
| Editing code while it runs | The services reload on save. If the code is in a normal Windows folder (`C:\...`), Docker often does not notice file changes, and everything is slower. Either run `docker compose restart <service>` after editing, or (better) clone the repository inside WSL (for example `\\wsl$\Ubuntu\home\<you>\CampusConnect`) and open it from there. |
| Ports already in use | The stack uses 8080, 3000 to 3005, 5432, 5672, 15672 and 6379. A locally installed Postgres (5432) or another app on 3000 will block the start. Stop the other program, or change the left-hand number of that port in the compose file (for example `"5433:5432"`). |
| `mounts denied` / path is not shared | Docker Desktop → Settings → Resources → File sharing: add the drive or folder that contains the project. |
| `.env` saved by a Windows editor | Fine. Windows line endings in `.env` files are read correctly. |
| Antivirus or OneDrive | Keep the project out of OneDrive-synced folders; syncing `node_modules`-heavy trees causes slow starts and locked files. |

## Start over from nothing

```
docker compose down -v
docker compose up --build
```

`-v` deletes the database volume, so all local data is gone and every database is created again.

## Everyday commands

| Task | Command |
|---|---|
| Start in the background | `docker compose up -d` |
| Stop | `docker compose down` |
| Logs of one service | `docker compose logs -f chat-service` |
| Restart one service | `docker compose restart carpool-service` |
| Rebuild after changing dependencies | `docker compose up -d --build -V <service>` |
| Create a migration after changing a Prisma schema | `docker compose exec <service> pnpm prisma migrate dev --name <what_changed>` |
| RabbitMQ dashboard | `http://localhost:15672` (guest / guest) |


Make IP address authtize while deployment !