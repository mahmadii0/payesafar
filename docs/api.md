# Payesafar API notes

All responses use:

```json
{"data": {}, "error": null}
```

or

```json
{"data": null, "error": {"code": "ERROR_CODE", "message": "Human-readable message"}}
```

Authentication uses an HTTP-only `payesafar_session` cookie with `SameSite=Lax`. In production or HTTPS, set `SESSION_SECURE=true`.

Departure timestamps must be RFC3339 with timezone offset, for example:

```json
"2027-01-02T15:04:05+03:30"
```

The server stores times in UTC. The trip origin is always `University`; clients must not send an origin.

Important privacy rule: phone numbers appear only in `GET /api/me` for the logged-in user and in `GET /api/requests/:id/contact` after an accepted request when the caller is the owner or requester.
