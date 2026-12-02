# Payesafar - University Student Travel Matching MVP

A complete runnable MVP where students can create university-origin trips, browse compatible trips, request to join, and reveal phone contact only after acceptance.

## Stack

- Backend: Go, Gin
- Database: MySQL in production/dev
- ORM: GORM with safe auto-migration
- Frontend: plain HTML/CSS/vanilla JavaScript served by the Go app
- API: REST JSON with HTTP-only session cookies

## Project structure

```text
cmd/server/main.go          App entry point
internal/config             Environment config
internal/database           GORM/MySQL connection and migration
internal/model              Database models
internal/service            Compatibility scoring
internal/middleware         Session authentication
internal/handler            REST API handlers
frontend                    Plain HTML/CSS/JS UI
docs/api.md                 API notes
```

## Database setup

Create a MySQL database and user. Example:

```sql
CREATE DATABASE payesafar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'payesafar'@'localhost' IDENTIFIED BY 'payesafar';
GRANT ALL PRIVILEGES ON payesafar.* TO 'payesafar'@'localhost';
FLUSH PRIVILEGES;
```

The executable reads process environment variables, not `.env` automatically. In PowerShell 7, copy the template **only for a new installation**, edit the DSN, and fill `JWT_SECRET` with a new random key (store it privately; reuse it across restarts):

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Generate the secret locally; paste it into the private .env file.
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Environment variables:

```env
PORT=8080
APP_ENV=development
DATABASE_DSN=payesafar:payesafar@tcp(127.0.0.1:3306)/payesafar?charset=utf8mb4&parseTime=True&loc=UTC
SESSION_SECURE=false
JWT_SECRET=
JWT_ISSUER=payesafar
JWT_AUDIENCE=payesafar-web
JWT_TTL_HOURS=168
```

`DATABASE_DSN` is the standard GORM MySQL DSN. Keep `parseTime=True` and `loc=UTC`.

## Run

```powershell
Get-Content .env | ForEach-Object {
    if ($_ -match '^([A-Z_]+)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process') }
}
go mod download
go run ./cmd/server
```

Open:

```text
http://localhost:8080
```

The app auto-migrates these tables: `users`, `travel_preferences`, `trips`, `join_requests`, and `notifications`.

## Safe migration notes

Back up the schema/data first and run the new executable once from the repository root against a development copy. No student-number backfill is required; do not invent numbers. Previous opaque cookies no longer authenticate. GORM auto-migration adds new columns without dropping existing data. `users.student_number` is nullable and unique, so existing users with `NULL` student numbers continue to work while every new registration must provide a valid unique number. MySQL permits multiple `NULL` values in a unique index.

`users.token_version` is added with default `1` and is used to revoke JWTs on logout. Existing zero values are updated to `1` during startup migration.

To verify schema in MySQL:

```sql
SHOW COLUMNS FROM users;
SHOW INDEX FROM users;
SHOW CREATE TABLE notifications;
SHOW CREATE TABLE join_requests;
SELECT COUNT(*) FROM users WHERE student_number IS NULL;
```

## Quick manual test / seed flow

There is no separate seed command; the UI and API make test data quickly:

1. Register Alice with phone `09111111111` and a valid student number such as `05111055373005`.
2. Save Alice preferences.
3. Create a future trip. Use the browser `datetime-local` control or API RFC3339 such as `2027-01-02T15:04:05+03:30`.
4. Logout.
5. Register Bob with phone `09222222222` and another valid student number such as `05211055373006`.
6. Save Bob preferences.
7. Browse trips, open Alice's trip, send request.
8. Logout/login as Alice, open "My trips", accept Bob's request.
9. Bob and Alice can now use "Show contact". Phone is not available before acceptance.

## Testing

Automated default tests include compatibility scoring, student-number validation, JWT parsing, trip validation, Tehran time parsing, and privacy response checks without requiring MySQL.

Run:

```powershell
go test ./...
```

Run the tagged HTTP and migration suite against **a disposable MySQL database** (no CGO needed). Create an empty `payesafar_test` schema and grant a test user privileges there. Tests create isolated, prefixed tables and leave them in that schema for inspection. Never point the suite at a development or production schema.

```powershell
$env:TEST_MYSQL_DSN='testuser:testpassword@tcp(127.0.0.1:3306)/payesafar_test?parseTime=true&loc=UTC'
go test -count=1 -tags integration ./internal/handler
```

Alternatively unset `TEST_MYSQL_DSN`, install a C compiler, and set `CGO_ENABLED=1` for the SQLite test path (SQLite cannot verify InnoDB locking).

For a real browser smoke test, start the app against a **separate disposable database**. Launch a dedicated Chromium/Edge with a temporary profile and `--remote-debugging-port=9222` (loopback only). With Node 22+ run `node tests/browser-smoke.mjs`. Defaults: `APP_URL=http://localhost:8080`, `CHROMIUM_DEBUG_URL=http://localhost:9222`. This registers test users and trips; close the test browser afterward.

## API time format

Trip creation accepts Tehran local datetime strings or RFC3339 timestamps with timezone offset:

```json
{"departure_at":"2027-01-02T15:04:05+03:30"}
```

The server stores departure times in UTC and returns `departure_at` formatted explicitly for `Asia/Tehran` with `+03:30`.

## Security notes for MVP

- Passwords are hashed with bcrypt.
- JWTs are signed with `JWT_SECRET` and stored only in an HTTP-only cookie.
- Logout increments `users.token_version`, invalidating existing tokens for that user.
- Unsafe cookie-authenticated requests enforce same-origin Origin/Referer checks.
- Server checks authorization on private operations.
- Phone numbers are excluded from public trip/request responses.
- Use `SESSION_SECURE=true` behind HTTPS.

JWTs use HS256, the configured issuer/audience, and a default lifetime of 168 hours. A logout revokes all existing devices for that user. For HTTPS terminate TLS at a trusted proxy, preserve the public Host, and set `APP_ENV=production` or `SESSION_SECURE=true`. Even login and registration require a matching Origin (or Referer); non-browser clients must supply it.

## Optional trip-form assistant

Set `OPENAI_API_KEY` in the server environment and restart. `OPENAI_MODEL` defaults to `gpt-4o-mini`; choose a Chat Completions model supporting strict Structured Outputs. `OPENAI_BASE_URL` defaults to `https://api.openai.com/v1` (the server appends `/chat/completions`). Override only with a trusted provider; it receives the API key. No migration is required.

On **Create a Trip**, only the explicit draft button sends the description to the provider. The assistant does not send account details, save descriptions, or book trips. The browser remembers only the switch setting. Skip, disable, or continue manually after an error. Review every suggestion: schema validation checks structure and allowed values, not the correctness of a model’s interpretation.

`POST /api/trips/prefill` accepts `{"description":"…"}` under the existing cookie and same-origin protections. The response `data` has the seven nullable **form** keys `type`, `role`, `destination`, `departureMode`, `departureAt`, `maxCompanions`, and `notes`. The final form still submits separately to `/api/trips`. Limits: 1,200 characters, five calls per authenticated user per calendar minute per server process, 15-second provider timeout. Do not include contact details or other personal data. Provider processing is subject to your provider account’s data policy.

**Trip form mapping.** The draft key is also the control's HTML `name`. IDs are assigned by `buildForm`, not by the Persian labels.

| Draft key / name | Control ID | Accepted value | Final create request key |
|---|---|---|---|
| `type` | `tripType` | select: `intra_city`, `inter_city` | `type` |
| `role` | `tripRole` | select: `driver`, `passenger` | `role` |
| `destination` | `tripDestination` | text, 120 characters (100 inter-city) | `destination_text` or `destination_city` |
| `departureMode` | `departureMode` | select: `immediate`, `scheduled`; immediate unavailable inter-city | `departure_mode` |
| `departureAt` | `departureAt` | Tehran RFC3339 → `datetime-local` at minute precision | `departure_at` |
| `maxCompanions` | `maxCompanions` | number, integer 1–20 | `max_companions` |
| `notes` | `tripNotes` | textarea, 500 characters | `notes` |

`tripDescription` is assistant input only; the University origin is not editable. The server reads `choices[0].message.content` only from a completed, non-refused Chat Completion. It requests the strict schema, rejects extra keys and normalizes only recognized values (including exact Persian option labels). Missing, mistyped or ungrounded suggestions stay null without discarding independent valid values. An empty draft returns `422 AI_EMPTY_DRAFT`. The browser removes untouched manual defaults once for draft review and applies only valid suggestions to the mounted controls; an empty retry does not erase edits. To exercise the actual dashboard and Go handler together, set `PREFILL_CHROME` to a Chromium executable and run `go test -count=1 ./internal/handler -run TestPrefillDashboardBrowser` (local mocked provider, no database or credentials required).

On failure check the server log for the provider status (`0` means no HTTP response), sanitized reason and request ID (fingerprinted for nonstandard IDs). Check the provider/model supports strict JSON Schema on `/chat/completions`; a compatible base URL alone does not guarantee this. `APP_ENV=development` also logs successful provider status. For local debugging, set `window.tripPrefillDebug = true` in DevTools before submitting: the console lists recognized non-null keys received and keys actually applied, never their values. Open `tests/prefill-ui.html` in Chrome to run the browser regression against mocked HTTP responses without an account or API key.
