# API reference

| Field             | Value                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version           | 0.1                                                                                                                                                     |
| Owner             | Each route's author                                                                                                                                     |
| Last updated      | 19 December 2026                                                                                                                                        |
| Related documents | [Engineering standards §6–§8](engineering-standards.md#6-backend-and-api) · [Documentation rules §5](documentation-rules.md#5-api-documentation-format) |

Base URL: `http://localhost:4000/api`. Every route except `POST /auth/login` and `GET /health` needs the auth cookie.

## Conventions

- Errors: `{ "error": "message", "code": "UPPER_SNAKE", "fields": { "name": "message" } }`, with `fields` only for validation errors.
- Offset lists: `?page=&pageSize=` → `{ items, total, page, pageSize, pages }`. Cursor lists: `?limit=&cursor=` → `{ items, nextCursor }`. `pageSize` and `limit` default to 20, at most 100.
- Money is a decimal string (`"1000.00"`). Times are ISO 8601 with offset; dates are `YYYY-MM-DD`.
- Live updates: `GET /events` is a Server-Sent Events stream.

## Route map

| Method | Path           | Auth               | Refs |
| ------ | -------------- | ------------------ | ---- |
| GET    | `/health`      | none               | none |
| POST   | `/auth/login`  | none               | none |
| POST   | `/auth/logout` | none               | none |
| GET    | `/auth/me`     | any signed-in user | none |
| GET    | `/events`      | any signed-in user | none |

Add each route here and below it in the same commit that adds the route.

### GET /health

Returns `200 { "status": "ok", "time": "<ISO 8601>" }`. Used by the demo and monitors.

### POST /auth/login

Staff sign in with a password and operators with a PIN; both use the phone number as the user name.

Request: `{ "phone": "9876543210", "secret": "…" }`. `phone` is 10 digits starting with 6 to 9. `secret` is 4 to 72 characters.

| Result                       | Meaning                                                                                                                                                                                                                                                                                                    |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200 { id, fullName, role }` | Sets an httpOnly, `SameSite=Lax` cookie valid for 12 hours (`Secure` in production). The token holds only the user id; the role is read from the database on every request.                                                                                                                                |
| `400` `VALIDATION`           | Malformed phone or missing secret; `fields` names each one.                                                                                                                                                                                                                                                |
| `401` `BAD_LOGIN`            | Wrong secret, unknown phone and inactive user all return the same message and take the same time, so the answer never says which was wrong.                                                                                                                                                                |
| `429` `TOO_MANY_TRIES`       | More than 5 tries for one phone and address, or more than 20 for one phone from any address, in 15 minutes. A try is counted when it starts, so requests sent at once cannot all pass. `Retry-After` gives the wait in seconds. A correct sign-in clears the address count and gives back the phone's try. |

### POST /auth/logout

Clears the cookie. Returns `204`.

### GET /auth/me

Returns `200 { id, role }` for the signed-in user, or `401`.

### GET /events

A Server-Sent Events stream for live screens. Each message is `event: <name>` with a JSON `data:` line, for example `event: schedule.changed` and `data: {"machineId":3}`. A comment line is sent every 25 seconds to keep the connection open. Names in use: `schedule.changed`, `queue.changed`, `payment.recorded`. Payloads carry ids only; the screen refetches what changed.

Events come from PostgreSQL `LISTEN/NOTIFY` on the channel `dharti_events`, so every API process sends them to its own open screens. A service publishes with `publish(db, { name, data })` from `lib/events.ts` after it writes.

## Errors from database rules

The error handler (`apps/api/src/lib/db-errors.ts`) maps each constraint name to one message and code. `machine_within_service_hours` returns `409` with code `MACHINE_SERVICE_DUE` and the database's sentence, for example "TR-03 has 1 h left before its service; this job needs 3 h".
