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

## Billing, payments and khata

| Method | Path                  | Auth         | Refs         |
| ------ | --------------------- | ------------ | ------------ |
| GET    | `/invoices`           | owner, staff | PS-23        |
| POST   | `/invoices`           | owner, staff | PS-23, PS-25 |
| GET    | `/invoices/:id`       | owner, staff | PS-23        |
| GET    | `/invoices/:id/print` | owner, staff | PS-23, PS-25 |
| GET    | `/payments`           | owner, staff | PS-24        |
| POST   | `/payments`           | owner, staff | PS-24        |
| GET    | `/khata`              | owner, staff | PS-23, PS-24 |
| GET    | `/khata/:farmerId`    | owner, staff | PS-23, PS-24 |

### GET /invoices

Lists active bills, newest first. **Auth:** owner, staff. Refs: PS-23.

**Query:** standard `page` and `pageSize`; optional `farmerId` and `q` (invoice number or farmer name).

**Response `200`:** `{ items, total, page, pageSize, pages }`. Each item includes the invoice number, farmer, issue and due dates, and total as a decimal string.

### POST /invoices

Creates one bill from confirmed, unbilled job cards for the same farmer. **Auth:** owner, staff. Refs: PS-23, PS-25.

**Request:** `{ "farmerId": 1, "jobCardIds": [1, 2], "dueOn": "2026-12-26" }`. Choose 1 to 100 distinct job card ids. The API takes quantities and booked rates from `job_card_billable`, locks the selected cards to prevent double billing, and inserts the invoice and its lines in one transaction. Invoice numbers follow `DAR/YYYY-YY/NNNNNN`. The tax note records that no GST was charged for agricultural machinery hire.

**Response `201`:** invoice details, including Hindi service descriptions and itemized quantities, rates and amounts. Publishes `invoice.created`.

**Errors:** `400` invalid input or due date before today · `401` not signed in · `403` wrong role · `409` a card is unconfirmed, belongs to another farmer, is already billed, or has no billable quantity recorded (`JOB_CARD_NOT_BILLABLE`, `JOB_CARD_ALREADY_BILLED`).

### GET /invoices/:id

Returns the invoice and its itemized lines. **Auth:** owner, staff. Refs: PS-23.

**Response `200`:** invoice header, farmer, tax note, total and lines. Money values are decimal strings.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` invoice not found.

### GET /invoices/:id/print

Returns a printable HTML bill in the farmer's preferred language, with Hindi as the default. **Auth:** owner, staff. Refs: PS-23, PS-25.

The page calls the browser print dialog. Farmer and service values are HTML-escaped before rendering.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` invoice not found.

### POST /payments

Records a receipt against the farmer's khata. **Auth:** owner, staff. Refs: PS-24.

**Request:** `{ "farmerId": 1, "amount": "250.00", "method": "upi", "reference": "UPI-123" }`. `method` is `cash`, `upi` or `bank_transfer`; UPI requires a reference. Payments reduce the farmer balance, not a chosen invoice.

**Response `201`:** receipt id, farmer, amount, method, reference and receiving staff member. Publishes `payment.recorded`.

**Errors:** `400` invalid amount, method or UPI reference, or an unknown farmer (`UNKNOWN_FARMER`) · `401` not signed in · `403` wrong role.

### GET /payments

Lists receipts newest first using a stable cursor. **Auth:** owner, staff. Refs: PS-24.

**Query:** `limit` (default 20, maximum 100), optional opaque `cursor`, optional `farmerId`.

**Response `200`:** `{ items, nextCursor }`. Each item has receipt time, farmer, amount, method, reference and receiving staff member. `nextCursor` is `null` after the last page.

### GET /khata

Lists current farmer balances, highest amount due first. **Auth:** owner, staff. Refs: PS-23, PS-24.

**Query:** standard `page` and `pageSize`; optional `q` (farmer name or phone), `villageId`, and `owing=true|false`.

**Response `200`:** `{ items, total, page, pageSize, pages }`, with billed, paid and due totals as decimal strings. Balances come from `farmer_balance`.

### GET /khata/:farmerId

Returns one farmer's current balance summary from `farmer_balance`. **Auth:** owner, staff. Refs: PS-23, PS-24.

**Response `200`:** farmer id, name, phone, village, total billed, total paid, balance due and oldest due date. Use the invoice and payment lists with `farmerId` for the itemized ledger.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` farmer not found.

**Follow-up:** Sending unpaid dues reminders belongs to the outbox module. This API exposes balances and receipts for that dependent work.
