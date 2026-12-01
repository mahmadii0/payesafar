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

Copy the example env file and adjust if needed:

```powershell
Copy-Item .env.example .env
```

Environment variables:

```env
PORT=8080
APP_ENV=development
DATABASE_DSN=payesafar:payesafar@tcp(127.0.0.1:3306)/payesafar?charset=utf8mb4&parseTime=True&loc=UTC
SESSION_SECURE=false
```

`DATABASE_DSN` is the standard GORM MySQL DSN. Keep `parseTime=True` and `loc=UTC`.

## Run

```powershell
go mod download
go run ./cmd/server
```

Open:

```text
http://localhost:8080
```

The app auto-migrates these tables: `users`, `travel_preferences`, `trips`, and `join_requests`.

## Quick manual test / seed flow

There is no separate seed command; the UI and API make test data quickly:

1. Register Alice with phone `111-111`.
2. Save Alice preferences.
3. Create a future trip. Use the browser `datetime-local` control or API RFC3339 such as `2027-01-02T15:04:05+03:30`.
4. Logout.
5. Register Bob with phone `222-222`.
6. Save Bob preferences.
7. Browse trips, open Alice's trip, send request.
8. Logout/login as Alice, open "My trips", accept Bob's request.
9. Bob and Alice can now use "Show contact". Phone is not available before acceptance.

## Testing

Automated default tests include compatibility scoring, trip validation, time parsing, and privacy response checks without requiring MySQL.

Run:

```powershell
go test ./...
```

There is also a broader HTTP handler integration test file behind the `integration` build tag. It uses GORM SQLite for fast in-memory tests and therefore needs CGO enabled on systems using `gorm.io/driver/sqlite`:

```powershell
$env:CGO_ENABLED=1
go test -tags integration ./internal/handler
```

Those integration tests cover registration/login, authenticated access, invalid trips, trip filtering, duplicate and own-trip requests, owner-only request decisions, contact privacy, and capacity enforcement.

## API time format

Trip creation accepts RFC3339 timestamps with timezone offset:

```json
{"departure_at":"2027-01-02T15:04:05+03:30"}
```

The server stores departure times in UTC.

## Security notes for MVP

- Passwords are hashed with bcrypt.
- Session ID is random and stored in an HTTP-only cookie.
- Server checks authorization on private operations.
- Phone numbers are excluded from public trip/request responses.
- Use `SESSION_SECURE=true` behind HTTPS.
- This MVP uses in-memory session storage; restarting the server logs users out. For production, use a persistent session store.
