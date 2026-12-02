# Payesafar API notes

All responses use:

```json
{"data": {}, "error": null}
```

or

```json
{"data": null, "error": {"code": "ERROR_CODE", "message": "Human-readable message"}}
```

Authentication uses a signed JWT in an HTTP-only `payesafar_token` cookie with `SameSite=Lax`. Set `JWT_SECRET` to a strong random value. Logout increments the user's `token_version`, invalidating existing tokens for that user. Unsafe cookie-authenticated methods validate same-origin `Origin`/`Referer` headers.

Registration requires `student_number`, stored as a string. New student numbers must be unique and valid 14-digit National University of Skill format. Existing users may have `NULL` student numbers after migration and can continue to log in.

Trip departure inputs are interpreted as Iran/Tehran local time when no offset is supplied, or as RFC3339 when an offset is supplied:

```json
"2027-01-02T15:04:05+03:30"
```

The server stores times in UTC and returns `departure_at` as an explicit Tehran RFC3339 timestamp with `+03:30`, plus `departure_at_utc` for debugging/integration.

The trip origin is always `University`; clients must not send an origin.

Important privacy rule: own account responses (register/login/me) may include the caller’s phone and student number. Other users’ phones appear only in `GET /api/requests/:id/contact` after an accepted request when the caller is the owner or requester. No public DTO includes student numbers.

## Dashboard operations

- `POST /api/trips`: snake_case fields; optional `departure_mode: "immediate"` for intra-city only, without `departure_at` (server now + 15 minutes). Otherwise supply `departure_at`.
- `GET /api/trips/:id/requests`: owner-only; includes requester compatibility or null, and `auto_accepted`.
- `POST /api/requests/:id/accept` or `/reject`: same owner-only transition as `PATCH /api/requests/:id` with `status`.
- `DELETE /api/requests/:id`: requester-only withdrawal of a pending or accepted request. Keeps the cancelled record and removes contact authorization. A full upcoming trip promotes the oldest pending request on withdrawal; later requests never bypass capacity.
- `GET /api/me/notifications?limit=20`, `PATCH /api/notifications/:id/read`: caller's own events only. Notifications never carry phones or student numbers.
