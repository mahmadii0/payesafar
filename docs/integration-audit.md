# Integration audit

## Existing frontend-to-backend mismatches

- The frontend is a multi-page RTL Persian app (`index.html`, `login.html`, `dashboard.html`) loading assets from `/css/...` and `/js/...`; the backend only served `/static` and `/`, so direct frontend asset/page routes were incomplete.
- Frontend registration posts `name`, `email`, `password`, and `phone`; the requested new `student_number` field was missing from both frontend and backend.
- Frontend expects cookie-based same-origin authentication and never stores credentials in `localStorage`, which fits an HttpOnly JWT cookie. Backend used an in-memory opaque session cookie, not JWT.
- Frontend trip creation uses `datetime-local`, converts it with `new Date(value).toISOString()`, and labels it as local time. Backend only accepted RFC3339 and returned Go time JSON in UTC. The app needs Tehran-explicit handling.
- Frontend owner lobby decisions call `POST /api/requests/:id/accept` and `POST /api/requests/:id/reject`; backend only had `PATCH /api/requests/:id`.
- Frontend request withdrawal calls `DELETE /api/requests/:id`; backend had no cancellation endpoint.
- Frontend notification menu calls `GET /api/me/notifications` and `PATCH /api/notifications/:id/read`; backend had no notification model/endpoints.
- Frontend lobby displays compatibility for incoming requests; backend request-list responses did not include compatibility.
- Frontend collection extraction accepts `items`, `trips`, `requests`, or direct arrays. Backend usually returned `items`, which is compatible, but some docs/UI text expected richer summaries.

## Client-side mock behavior

- Preview mode (`?preview=1` on localhost) intentionally uses `sessionStorage` and hardcoded sample trips, requests, profile preferences, and notifications for UI review only.
- Real mode already uses API calls for auth, trips, preferences, requests, lobby, connection/contact, and notifications. Missing backend endpoints caused some real flows to fail.
- Capacity checks and request decisions are visually prechecked in the frontend, but the backend remains the source of truth and must enforce them.

## Required API/model/database changes

- Add nullable unique `users.student_number` for safe existing-user migration, plus `users.token_version` for JWT logout invalidation.
- Add a `notifications` table for the existing notification UI.
- Add JWT auth manager using a strong `JWT_SECRET`, HttpOnly SameSite=Lax cookie, expiry, issuer/audience validation, token ID, and token version.
- Add CSRF Origin/Referer verification for unsafe same-origin cookie requests.
- Add `DELETE /api/requests/:id`, `POST /api/requests/:id/accept`, `POST /api/requests/:id/reject`, `GET /api/me/notifications`, and `PATCH /api/notifications/:id/read`.
- Keep existing `PATCH /api/requests/:id` for API compatibility.
- Return trip departure timestamps as explicit Tehran RFC3339 strings while storing UTC in MySQL.
- Parse trip inputs as Tehran local time when no offset is present, and accept standard RFC3339 strings with offsets.

## Ambiguous behavior resolved from code

- Existing users may have no student number; the new column is nullable. New registrations require a valid, unique student number.
- The localhost preview branch was removed from the delivered workspace: even `?preview=1` now requires a real login. UI sorting and display remain local; there is no stored browser business data.
- The lobby explicitly promises FIFO replacement on withdrawal from a full upcoming trip. New requests may wait even when full. Manual acceptance is owner-only; a withdrawal, promotion and their notifications commit atomically. A cancelled request can re-enter at the back of the queue using its existing unique row. Rejected requests cannot reapply. Seat labels remain presentation, not seat reservations.
- Intra-city immediate departures previously expired in transit. Immediate mode now offers a 15-minute coordination window assigned by the server. Inter-city trips still require a schedule. All wall-clock inputs and date filter boundaries refer to Tehran.
- Account identity is read-only in the delivered profile UI. Preference changes are persisted. No registry lookup or enrollment verification is implied by a valid student number.
