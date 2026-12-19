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

| Method | Path          | Auth | Refs      |
| ------ | ------------- | ---- | --------- |
| GET    | `/health`     | none | none      |
| POST   | `/auth/login` | No   | Issue #15 |
| GET    | `/auth/me`    | Yes  | Issue #15 |

### POST /auth/login

Create a session for an active staff or operator account. **Auth:** none. Refs: issue #15.

**Request**

Validate the body with `authLoginSchema` from `packages/shared`. Staff and owner accounts send `{ "phone": "9000000001", "password": "…" }`. Operators send `{ "phone": "9000000001", "pin": "…" }`. The client does not send a role; the server loads it from the account record.

**Response `200`:** `{ "user": { "id": "1", "fullName": "…", "role": "staff" } }` and an httpOnly, SameSite=Lax session cookie.

**Errors:** `400` malformed phone or missing credential (`fields`) · `401` credentials not accepted · `429` too many attempts

### GET /auth/me

Return the current active account for the session cookie. **Auth:** required. Refs: issue #15.

**Response `200`:** `{ "user": { "id": "1", "fullName": "…", "role": "staff" } }`

**Errors:** `401` no valid session
Add each route here and below it in the same commit that adds the route.

### GET /health

Returns `200 { "status": "ok", "time": "<ISO 8601>" }`. Used by the demo and monitors.

## Errors from database rules

The error handler (`apps/api/src/lib/db-errors.ts`) maps each constraint name to one message and code. `machine_within_service_hours` returns `409` with code `MACHINE_SERVICE_DUE` and the database's sentence, for example "TR-03 has 1 h left before its service; this job needs 3 h".
