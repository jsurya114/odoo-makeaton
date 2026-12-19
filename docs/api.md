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

| Method | Path                       | Auth                   | Refs         |
| ------ | -------------------------- | ---------------------- | ------------ |
| GET    | `/health`                  | none                   | none         |
| POST   | `/auth/login`              | none                   | none         |
| POST   | `/auth/logout`             | none                   | none         |
| GET    | `/auth/me`                 | any signed-in user     | none         |
| GET    | `/events`                  | any signed-in user     | none         |
| GET    | `/farmers`                 | owner, staff           | PS-2         |
| POST   | `/farmers`                 | owner, staff           | PS-2         |
| GET    | `/farmers/:id`             | owner, staff           | PS-2         |
| GET    | `/farmers/:id/fields`      | owner, staff           | PS-2, PS-4   |
| POST   | `/farmers/:id/fields`      | owner, staff           | PS-4         |
| GET    | `/outbox`                  | owner, staff           | PS-5         |
| POST   | `/outbox/:id/sent`         | owner, staff           | PS-5         |
| POST   | `/outbox/:id/failed`       | owner, staff           | PS-5         |
| GET    | `/requests`                | owner, staff           | PS-1         |
| POST   | `/requests/missed-call`    | owner, staff           | PS-1         |
| POST   | `/requests`                | owner, staff           | PS-1         |
| POST   | `/requests/:id/call-back`  | owner, staff           | PS-1, PS-2   |
| GET    | `/jobs`                    | owner, staff, operator | PS-11        |
| POST   | `/job-cards`               | operator               | PS-11        |
| GET    | `/job-cards/:id`           | owner, staff, operator | PS-11        |
| POST   | `/job-cards/:id/finish`    | operator               | PS-11, PS-14 |
| POST   | `/job-cards/:id/photo`     | operator               | PS-12        |
| GET    | `/job-cards/:id/photo`     | owner, staff, operator | PS-12        |
| POST   | `/job-cards/:id/confirm`   | operator               | PS-12        |
| POST   | `/job-cards/:id/dispute`   | operator               | PS-12        |
| POST   | `/field-cash`              | operator               | none         |
| GET    | `/field-cash`              | owner, staff           | none         |
| POST   | `/field-cash/:id/handover` | owner, staff           | none         |
| POST   | `/fuel`                    | owner, staff, operator | PS-15        |
| GET    | `/fuel`                    | owner, staff           | PS-15        |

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

A Server-Sent Events stream for live screens. Each message is `event: <name>` with a JSON `data:` line, for example `event: schedule.changed` and `data: {"machineId":3}`. A comment line is sent every 25 seconds to keep the connection open. Names in use: `schedule.changed`, `queue.changed`, `payment.recorded`, `farmer.changed`, `outbox.changed`, `request.changed`, `job-card.changed`, `field-cash.changed`, `fuel.changed`. Payloads carry ids only; the screen refetches what changed.

Events come from PostgreSQL `LISTEN/NOTIFY` on the channel `dharti_events`, so every API process sends them to its own open screens. A service publishes with `publish(db, { name, data })` from `lib/events.ts` after it writes.

### Farmers

Every farmers response sends `Cache-Control: no-store`, because it holds phone numbers and balances. Operators and partners get `403`.

**`GET /farmers?q=&villageId=&sort=&page=&pageSize=`** returns an offset page of `{ id, fullName, phone, villageId, villageName, villageNameHi }`. `q` (at least 2 characters) matches the name or village anywhere in the text, and the phone from its start, so "9811" finds the number. `sort` is `name` (default) or `newest`; ties are broken by id, so pages never skip or repeat a farmer.

**`POST /farmers`** with `{ fullName, phone, villageId, farmerGroupId?, preferredLanguage? }` returns `201` and the new farmer's profile. An existing phone number gives `409 PHONE_TAKEN` on `phone`; an unknown village gives `400 BAD_VILLAGE` on `villageId`.

**`GET /farmers/:id`** returns the profile: the list fields plus `preferredLanguage`, `groupName`, `createdAt`, `fieldCount`, `khata` (`totalBilled`, `totalPaid`, `balanceDue`, `oldestDueOn`, from the `farmer_balance` view), `bookings` (`total` and the 10 most recent) and `toolsOut` (open checkouts, at most 10). `404` when the farmer does not exist.

**`GET /farmers/:id/fields?page=&pageSize=`** returns an offset page of `{ id, villageId, label, areaAcres, enteredArea, enteredUnit }`.

**`POST /farmers/:id/fields`** with `{ villageId, label, enteredArea, enteredUnit }` (`acre` or `bigha`) returns `201` and the saved field. The area is saved once in acres, converted with the village's district `acres_per_bigha`, and the entered size and unit are kept: `12` bigha in Indore saves as `"3.00"` acres. A result over 500 acres, or under 0.01 acre, gives `400 BAD_AREA` on `enteredArea`. A second field with the same name for one farmer gives `409 FIELD_NAME_TAKEN` on `label`.

Every change sends the live event `farmer.changed` with `{ id }`.

### Outbox

We send no SMS or WhatsApp ourselves. A module that wants to tell a farmer something calls `outbox.queue()`, which fills a stored `message_template` in the farmer's language and leaves the text here. Staff pass each message on and mark it. Every outbox response sends `Cache-Control: no-store`.

**`GET /outbox?status=&limit=&cursor=`** returns a cursor page, newest first: `{ items, nextCursor }`, where an item is `{ id, toPhone, templateCode, language, body, status, createdAt, sentAt }`. `status` is `queued` (default), `sent` or `failed`. Send the previous `nextCursor` to get the next page; a cursor this server did not make gives `400 BAD_CURSOR`.

**`POST /outbox/:id/sent`** and **`POST /outbox/:id/failed`** return `204` and move a queued message to that status (a sent message also gets `sentAt`). A message that does not exist gives `404`; one that is already sent or failed gives `409 OUTBOX_HANDLED`.

Every change sends the live event `outbox.changed`, with `{ id }` when one message changed.

### Requests

Calls, missed calls, voice notes and walk-ins wait here until staff call the farmer back. Every response sends `Cache-Control: no-store`.

**`GET /requests?status=&channel=&page=&pageSize=`** returns an offset page, **oldest first** (the farmer who called first is served first), of `{ id, channel, callerPhone, farmerId, farmerName, serviceName, note, receivedAt, status, handledAt }`. `status` is `new` (default), `called_back`, `booked` or `declined`; `channel` is optional.

**`POST /requests/missed-call`** with `{ phone, calledAt? }` logs a missed call and returns `{ request, merged }`. `calledAt` is when the call came in (an ISO time with a zone); left out, it means now. A time more than 5 minutes ahead or more than 7 days ago gives `400 BAD_CALL_TIME` on `calledAt`. A repeat call from a number that already has an open request does not start another: it **joins** that request, which keeps the earliest time, and the answer is `200` with `merged: true` (`201` and `merged: false` when a new request started). Ten calls at the same moment still make one request.

**`POST /requests`** with `{ channel, callerPhone, rentalServiceId?, note? }` logs a call, voice note or walk-in the same way (`channel` is `call`, `whatsapp_voice` or `walk_in`). A note on a repeat contact is added to the request's note.

**`POST /requests/:id/call-back`** with `{ fullName?, villageId? }` records that staff called the farmer back. It uses the farmer who owns the caller's number; when there is none it needs both `fullName` and `villageId` (`400 FARMER_NEEDED` otherwise) and creates the farmer. It returns the request as `called_back` with `farmerId` set, and the screen then moves on to a booking. A request that is no longer `new` gives `409 REQUEST_HANDLED`; the person who handled it is recorded from the sign-in, never from the body.

Every change sends the live event `request.changed` with `{ id }`.

### Operator's day and job cards

An operator only ever sees and changes their own jobs: for another operator's job or card the answer is `404`, never "not yours". Responses send `Cache-Control: no-store`. Meters (`"1204.5"`), areas, litres and amounts are exact decimal text.

**`GET /jobs?date=&operatorId=&page=&pageSize=`** returns an offset page of an operator's jobs for one business day (IST; today when `date` is left out), earliest first, from the `operator_job` view: `{ bookingId, operatorId, startsAt, endsAt, farmerName, farmerPhone, fieldLabel, areaAcres, villageName, serviceName, billingUnit, machineId, machineCode, machineEngineHours, jobCardId, stage }`. `stage` is `not_started`, `working`, `finished` (waiting for the farmer) or `confirmed`. An operator always gets their own day; staff and the owner see every operator, or one with `operatorId`.

**`POST /job-cards`** with `{ bookingId, hourMeterStart, startedAt? }` starts the job on the machine of its schedule and returns `201` and the job card. `startedAt` is when the operator really started (an ISO time with a zone; now when left out); a time more than 5 minutes ahead or 7 days ago gives `400 BAD_START_TIME`. A job already started gives `409 JOB_STARTED`.

**`POST /job-cards/:id/finish`** with `{ hourMeterEnd, endedAt?, downtimeMinutes?, downtimeReason?, areaCoveredAcres }` finishes the job once. Stuck time needs a reason (on `downtimeReason`). The database refuses an end reading that is impossible for the time worked (`400 METER_IMPLAUSIBLE`) or stuck time longer than the meter hours (`400 DOWNTIME_TOO_LONG`); an end reading below the start gives `400 METER_ORDER`. A finished or confirmed job gives `409`.

**`POST /job-cards/:id/photo`** takes `multipart/form-data` with one file in the part `photo` (JPEG, PNG or WebP, at most 5 MB) and keeps it as the finished-field photo. The type comes from the file's first bytes, not its name: anything else gives `400 BAD_PHOTO`, and a larger file `413 TOO_LARGE`. A new photo replaces the old one until the farmer confirms. **`GET /job-cards/:id/photo`** returns the image.

**`POST /job-cards/:id/confirm`** records the farmer's confirmation on the operator's phone. It needs end readings and a photo first (`400 EVIDENCE_MISSING`). **`POST /job-cards/:id/dispute`** with `{ note }` records what the farmer disagrees with, and the job stays unconfirmed.

A job card is `{ id, bookingId, machineId, machineCode, operatorId, startedAt, endedAt, hourMeterStart, hourMeterEnd, downtimeMinutes, downtimeReason, areaCoveredAcres, hasPhoto, farmerConfirmedAt, farmerDisputeNote, billableQuantity, billingUnit, quotedRate }`. `billableQuantity` appears once the farmer has confirmed, from the `job_card_billable` view: a 4.5-hour meter difference with 60 minutes stuck gives `"3.50"` hours at `"1000.00"`.

**`POST /field-cash`** with `{ jobCardId, amount }` records cash the operator took from the farmer on site. **`GET /field-cash`** lists cash still with operators, oldest first, and **`POST /field-cash/:id/handover`** marks it handed over to the signed-in office user (`409 CASH_HANDED_OVER` if it already was). This is not a payment and does not change khata.

**`POST /fuel`** with `{ machineId, jobCardId?, litres, amount, engineHoursAtFill }` logs a diesel fill. An operator must give their own job card, and its machine must match (`400 WRONG_MACHINE`); staff may log any fill. **`GET /fuel?machineId=&page=&pageSize=`** lists fills, newest first, for staff and the owner.

Live events: `job-card.changed` (`{ id, bookingId }`), `field-cash.changed` and `fuel.changed` (`{ id }`).

## Errors from database rules

The error handler (`apps/api/src/lib/db-errors.ts`) maps each constraint name to one message and code. `machine_within_service_hours` returns `409` with code `MACHINE_SERVICE_DUE` and the database's sentence, for example "TR-03 has 1 h left before its service; this job needs 3 h".
