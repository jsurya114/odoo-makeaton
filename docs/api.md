# API reference

| Field | Value |
| Version | 0.1 |
| Owner | Each route's author |
| Last updated | 19 December 2026 |
| Related documents | [Engineering standards §6–§8](engineering-standards.md#6-backend-and-api) · [Documentation rules §5](documentation-rules.md#5-api-documentation-format) |

Base URL: `http://localhost:4000/api`. Every route except `POST /auth/login`, `POST /auth/refresh` and `GET /health` needs the auth cookie.

## Conventions

- Errors: `{ "error": "message", "code": "UPPER_SNAKE", "fields": { "name": "message" } }`, with `fields` only for validation errors.
- Offset lists: `?page=&pageSize=` → `{ items, total, page, pageSize, pages }`. Cursor lists: `?limit=&cursor=` → `{ items, nextCursor }`. `pageSize` and `limit` default to 20, at most 100.
- Money is a decimal string (`"1000.00"`). Times are ISO 8601 with offset; dates are `YYYY-MM-DD`.
- Live updates: `GET /events` is a Server-Sent Events stream.
- CORS: only `WEB_ORIGIN` (default `http://localhost:5173`) gets CORS headers, with credentials so the auth cookie is sent. Preflight allows `GET` and `POST` with `Content-Type` and is cached for 10 minutes. Other origins get no CORS headers.

## Route map

| Method | Path                                  | Auth                           | Refs         |
| ------ | ------------------------------------- | ------------------------------ | ------------ |
| GET    | `/health`                             | none                           | none         |
| POST   | `/auth/login`                         | none                           | none         |
| POST   | `/auth/refresh`                       | none (refresh cookie)          | none         |
| POST   | `/auth/logout`                        | none                           | none         |
| GET    | `/auth/me`                            | any signed-in user             | none         |
| POST   | `/auth/farmer-signup`                 | none                           | PS-1         |
| POST   | `/auth/request-access`                | none                           | none         |
| GET    | `/signup-requests`                    | owner                          | none         |
| POST   | `/signup-requests/:id/approve`        | owner                          | none         |
| POST   | `/signup-requests/:id/reject`         | owner                          | none         |
| GET    | `/events`                             | owner, staff, operator         | none         |
| GET    | `/my`                                 | farmer                         | PS-2         |
| GET    | `/my/fields`                          | farmer                         | PS-4         |
| POST   | `/my/fields`                          | farmer                         | PS-4         |
| GET    | `/my/bookings`                        | farmer                         | PS-8         |
| POST   | `/my/bookings`                        | farmer                         | PS-8         |
| GET    | `/my/bookings/:id`                    | farmer                         | PS-8, PS-12  |
| GET    | `/farmers`                            | owner, staff                   | PS-2         |
| POST   | `/farmers`                            | owner, staff                   | PS-2         |
| GET    | `/farmers/:id`                        | owner, staff                   | PS-2         |
| GET    | `/farmers/:id/fields`                 | owner, staff                   | PS-2, PS-4   |
| POST   | `/farmers/:id/fields`                 | owner, staff                   | PS-4         |
| GET    | `/farmers/:id/access`                 | owner, staff                   | PS-2         |
| POST   | `/farmers/:id/access`                 | owner, staff                   | PS-2         |
| GET    | `/villages`                           | none                           | PS-2         |
| GET    | `/villages/lookup`                    | owner, staff                   | PS-2         |
| POST   | `/villages`                           | owner, staff                   | PS-2, PS-4   |
| GET    | `/services`                           | owner, staff, farmer           | PS-6         |
| GET    | `/availability`                       | owner, staff                   | PS-6, PS-7   |
| POST   | `/bookings`                           | owner, staff                   | PS-6, PS-7   |
| GET    | `/queue`                              | owner, staff                   | PS-8         |
| GET    | `/queue/offers`                       | owner, staff                   | PS-8         |
| POST   | `/bookings/:id/queue-jump`            | owner, staff                   | PS-8         |
| GET    | `/schedule`                           | owner, staff                   | PS-6         |
| PATCH  | `/bookings/:id`                       | owner, staff                   | PS-10        |
| POST   | `/bookings/:id/cancel`                | owner, staff                   | PS-10        |
| POST   | `/bookings/:id/reschedule`            | owner, staff                   | PS-10        |
| GET    | `/operators`                          | owner, staff                   | PS-7         |
| POST   | `/operators/:id/leave`                | owner, staff                   | PS-7         |
| POST   | `/machines/:id/breakdown`             | owner, staff                   | PS-21        |
| GET    | `/tools/available`                    | owner, staff                   | PS-16        |
| GET    | `/tools/:id/quote`                    | owner, staff                   | PS-16, PS-17 |
| GET    | `/tool-checkouts`                     | owner, staff                   | PS-16, PS-18 |
| POST   | `/tool-checkouts`                     | owner, staff                   | PS-16        |
| GET    | `/tool-checkouts/:id/settlement`      | owner, staff                   | PS-17        |
| POST   | `/tool-checkouts/:id/return`          | owner, staff                   | PS-16, PS-17 |
| GET    | `/outbox`                             | owner, staff                   | PS-5         |
| POST   | `/outbox/:id/sent`                    | owner, staff                   | PS-5         |
| POST   | `/outbox/:id/failed`                  | owner, staff                   | PS-5         |
| GET    | `/requests`                           | owner, staff                   | PS-1         |
| POST   | `/requests/missed-call`               | owner, staff                   | PS-1         |
| POST   | `/requests`                           | owner, staff                   | PS-1         |
| POST   | `/requests/:id/call-back`             | owner, staff                   | PS-1, PS-2   |
| POST   | `/requests/straw-reaper-offer`        | owner, staff                   | PS-22        |
| GET    | `/machine-types`                      | owner, staff                   | PS-19        |
| GET    | `/machines`                           | owner, staff                   | PS-19        |
| POST   | `/machines`                           | owner, staff                   | PS-19        |
| GET    | `/machines/:id`                       | owner, staff                   | PS-19        |
| PATCH  | `/machines/:id`                       | owner, staff                   | PS-19        |
| POST   | `/machines/:id/service`               | owner, staff                   | PS-19        |
| GET    | `/machines/service-due`               | owner, staff                   | PS-19        |
| GET    | `/spare-parts`                        | owner, staff                   | PS-20        |
| POST   | `/spare-parts/:id/purchases`          | owner, staff                   | PS-20        |
| GET    | `/dashboard`                          | owner                          | PS-29        |
| GET    | `/dashboard/machines`                 | owner                          | PS-29        |
| GET    | `/dashboard/dues`                     | owner                          | PS-29        |
| GET    | `/jobs`                               | owner, staff, operator         | PS-11        |
| POST   | `/job-cards`                          | operator                       | PS-11        |
| GET    | `/job-cards/:id`                      | owner, staff, operator, farmer | PS-11        |
| POST   | `/job-cards/:id/finish`               | operator                       | PS-11, PS-14 |
| POST   | `/job-cards/:id/photos`               | operator                       | PS-12        |
| GET    | `/job-cards/:id/photos`               | owner, staff, operator, farmer | PS-12        |
| DELETE | `/job-cards/:id/photos/:photoId`      | operator                       | PS-12        |
| GET    | `/job-cards/:id/photos/:photoId/file` | owner, staff, operator, farmer | PS-12        |
| POST   | `/job-cards/:id/confirm`              | farmer, operator, owner, staff | PS-12        |
| POST   | `/job-cards/:id/dispute`              | farmer, operator, owner, staff | PS-12        |
| POST   | `/field-cash`                         | operator                       | none         |
| GET    | `/field-cash`                         | owner, staff                   | none         |
| POST   | `/field-cash/:id/handover`            | owner, staff                   | none         |
| POST   | `/fuel`                               | owner, staff, operator         | PS-15        |
| GET    | `/fuel`                               | owner, staff                   | PS-15        |

Add each route here and below it in the same commit that adds the route.

### GET /health

Returns `200 { "status": "ok", "time": "<ISO 8601>" }`. Used by the demo and monitors.

### POST /auth/login

Staff sign in with a password and operators with a PIN; both use the phone number as the user name. The client sends no role: the login page has one form for every role, and the response's `role` decides where the app goes next.

Request: `{ "phone": "9876543210", "secret": "…" }`. `phone` is 10 digits starting with 6 to 9. `secret` is 4 to 72 characters.

| Result | Meaning |
| `200 { id, fullName, role }` | Sets two httpOnly, `SameSite=Lax` cookies (`Secure` in production): `dharti_session`, the access token, valid for 15 minutes, and `dharti_refresh`, the refresh token, valid for 7 days and sent only to `/api/auth/*`. Each token holds only the user id and session version; the role is read from the database on every request. |
| `400` `VALIDATION` | Malformed phone or missing secret; `fields` names each one. |
| `401` `BAD_LOGIN` | Wrong secret, unknown phone and inactive user all return the same message and take the same time, so the answer never says which was wrong. |
| `429` `TOO_MANY_TRIES` | More than 5 tries for one phone and address, or more than 20 for one phone from any address, in 15 minutes. A try is counted when it starts, so requests sent at once cannot all pass. `Retry-After` gives the wait in seconds. A correct sign-in clears the address count and gives back the phone's try. |

### POST /auth/refresh

Called by the web app when a request answers `401` because the access token has ended, and every 10 minutes while the app is open. It needs no body: the browser sends the refresh cookie. Returns `204` and sets a new access token and a new refresh token.

Each sign-in is a row in `login_session`, and a refresh token names that session and carries a one-time id. Every refresh swaps the id, so a copied token works once at most. If an id that was already swapped comes back more than two minutes after the swap, the whole session ends and the person signs in again. Within those two minutes (two open tabs refreshing together, or a phone that lost the answer to a refresh) the old id still works and gets a fresh pair of cookies; the two minutes are counted from the swap, so replays cannot stretch them. Every request may carry `X-Account-Id` (the account the page believes it is using); if the cookies belong to another account, because another tab signed in as someone else, the answer is `409 ACCOUNT_CHANGED` and the page reloads. A session cannot be refreshed 30 days after its sign-in, however often it was refreshed, and the user is read from the database, so a deactivated user, or one whose session version was raised, gets `401`. A refresh token cannot open any other route, and an access token cannot refresh.

### POST /auth/logout

Ends the session named by the refresh cookie, so a copy of that refresh token stops working at once, and clears both cookies. Returns `204`. An access token already issued works until its 15 minutes end.

### GET /auth/me

Returns `200 { id, role }` for the signed-in user, or `401`.

### GET /events

A Server-Sent Events stream for live screens. Each message is `event: <name>` with a JSON `data:` line, for example `event: schedule.changed` and `data: {"machineId":3}`. A comment line is sent every 25 seconds to keep the connection open. Names in use: `schedule.changed`, `queue.changed`, `payment.recorded`, `farmer.changed`, `outbox.changed`, `request.changed`, `job-card.changed`, `field-cash.changed`, `fuel.changed`, `tools.changed`, `parts.changed`, `payment-claim.changed`. Payloads carry ids only; the screen refetches what changed.

Events come from PostgreSQL `LISTEN/NOTIFY` on the channel `dharti_events`, so every API process sends them to its own open screens. A service publishes with `publish(db, { name, data })` from `lib/events.ts` after it writes.

### Farmer portal

A farmer signs in on the same login page with their phone number and a PIN of at least 6 characters. The farmer always comes from the login, never from the request, so there is no farmer id in these routes. Nothing is cached.

**`POST /auth/farmer-signup`** with `{ fullName, phone, villageId, preferredLanguage?, }` saves a new farmer with a closed login and returns `202 { status: "waiting" }`. There is no session and no PIN: we cannot check who holds the phone, so the login opens only when the office has called the number and given a PIN. A phone number that already has a khata, or already asked, gives `409 KNOWN_FARMER` on `phone`. At most 5 tries an hour from one address, then `429`.

**`GET /farmers/:id/access`** (owner, staff) returns `{ status, since }`: `none`, `waiting` (signed up, nobody has called yet) or `active`. **`POST /farmers/:id/access`** with `{ pin }` gives the farmer a login, opens one they asked for, or sets a new PIN, and writes it to the audit log. Every session the farmer had ends at once, so the old PIN's holder gets `401`. The PIN is stored hashed and never returned.

**`GET /my`** returns the farmer's own profile in the shape of `GET /farmers/:id`; **`GET`** and **`POST /my/fields`** work like `/farmers/:id/fields`.

**`GET /my/bookings?page=&pageSize=`** returns an offset page of the farmer's bookings, the ones waiting for their answer first, then the newest: `{ id, stage, serviceName, serviceNameHi, billingUnit, quotedRate, estimatedQuantity, preferredDate, fieldLabel, areaAcres, queuePosition, startsAt, endsAt, machineCodes, operatorName, operatorPhone, jobCardId, cancelReason }`. `stage` is `queued`, `scheduled`, `working`, `to_confirm`, `disputed`, `confirmed` or `cancelled`. **`GET /my/bookings/:id`** returns one of them, or `404` for another farmer's.

**`POST /my/bookings`** with `{ serviceId, fieldId, preferredDate, estimatedQuantity, crop? }` joins the fair queue and returns `201` with the booking. The rate, season and field rules are those of `POST /bookings`. A day that has passed gives `400 PAST_DATE`; a sixth waiting booking gives `409 TOO_MANY_WAITING`, counted inside the booking transaction so two requests at once cannot both pass. The office has no such limit.

The farmer opens the finished work at `GET /job-cards/:id` with its photos, and answers with `POST /job-cards/:id/confirm` or `/dispute`. Another farmer's card is `404`.

### GET /services

Returns `{ items: [{ id, code, name, nameHi, billingUnit, needsOperator }] }`, the rental services a booking can be made for. It feeds the booking form's choice list.

### GET /availability

Query: `serviceId`, `villageId`, `startsAt` (ISO 8601 with offset), `hours` (0.5 to 12, in half hours).

Returns what is free for the slot: `{ service, startsAt, endsAt, requirements: [{ machineType, quantity, options: [{ machineId, code, travelMinutes, hoursLeft }] }], operators: [{ operatorId, fullName }], bookable, problems }`.

- A machine is listed only if it is available, has no live block overlapping the slot (including its travel), and has enough engine hours left before its service for the job (`hoursLeft`, `null` for machines with no engine).
- `travelMinutes` is the drive from the village of the machine's previous job **that same day** to the village of the **field** (a farmer's field can be in another village than their home) (straight-line distance at 30 km/h, rounded up to 5 minutes). A machine with no earlier job that day starts from the depot with no travel. Both are assumptions until the owner gives real road times.
- `operators` are free from the earliest departure of the machines that would be booked (the operator rides with the machine), listed with the least booked hours that week first, so a booking uses the same window and spreads the work.
- `bookable` is false, with a sentence in `problems`, when any needed machine type or the operator has none free.

### POST /bookings

Body: `{ farmerId, fieldId, serviceId, preferredDate, crop?, estimatedQuantity, slot?: { startsAt, hours }, requestId? }`.

Creates the booking, prices it from the rate card (the farmer group's own rate first, then the standard rate, for the preferred date) and files it under the season of that date, in one transaction.

- Without `slot` the booking joins the queue: `201 { id, status: "queued", quotedRate, queuePosition }`.
- With `slot` it also books one free machine for each type the service needs (a tractor and a rotavator for tractor work) and a free operator, then becomes `scheduled`: `201 { id, status: "scheduled", quotedRate, blocks: [{ machineId, code, startsAt, endsAt, travelMinutes }], operatorId }`. Each block starts early by the travel time.
- With `slot` the farmer also gets the booking-confirmed text in the outbox.
- With `requestId` the booking is linked to that request, keeps the time the farmer first asked as its place in the queue, and the request becomes `booked`. `409 REQUEST_HANDLED` when it is already booked or declined, `409 REQUEST_OF_OTHER_FARMER` when another farmer made it, `404` when it does not exist.
- `409 SLOT_NOT_FREE` with the reason ("No free tractor at that time") when the slot cannot be filled. `409 MACHINE_BUSY` or `OPERATOR_BUSY` when someone else took it a moment earlier, and `409 MACHINE_SERVICE_DUE` when the job would run a machine past its service. In every case nothing is saved.
- `400 WRONG_FIELD` when the field belongs to another farmer; `400 NO_RATE` or `NO_SEASON` when the date has no rate or season; `404` for an unknown farmer or service.

### GET /queue

Query: `serviceId` (optional), `q` (part of the farmer's name), `page`, `pageSize` (default 20, at most 100). Returns `{ items, total, page, pageSize, pages }` where each item is `{ bookingId, serviceId, serviceName, position, farmerId, farmerName, villageName, preferredDate, queuedAt, priority, overrideReason }`. Within a service, higher priority first, then the time the farmer first asked.

### GET /queue/offers

Suggestions for freed slots, for the office only. Returns `{ items }`, at most 8, soonest first. Each item is `{ machineId, machineCode, serviceId, serviceName, startsAt, hours, candidates }`: a cancelled job whose work start is still ahead, on a machine that is `available` and not booked over the same time. `candidates` holds up to 3 waiting bookings of the same service, in queue order, each `{ bookingId, position, farmerName, villageName, preferredDate, priority, overrideReason, sameDay }`. Only farmers the availability check says can be served at that time are listed, so a village too far away or a machine out of engine hours is skipped. `sameDay` is true when the farmer wanted that day. Nothing is booked: the office gives the slot with `POST /bookings/:id/reschedule` using `startsAt` and `hours`, and the farmer then leaves the list. The machine that does the job is chosen at that moment, so it can differ from the freed one.

### POST /bookings/:id/queue-jump

Body: `{ priority: 1..9, reason }`. Moves a queued booking up. The reason is required (at least 5 characters) and, with the staff member's id, is saved on the booking and written to `audit_log` (`action: "queue_jump"`, details with the reason and positions before and after) in the same transaction. Returns `{ bookingId, fromPosition, toPosition, priority }`. `409 NOT_QUEUED` if the booking is no longer waiting, `409 ALREADY_PRIORITISED` if it already has that priority or higher.

### GET /schedule

Query: `date` (`YYYY-MM-DD`, India time). Returns everything the booking board draws for that day: `{ date, machines: [{ id, code, type, status }], machineBlocks: [{ id, machineId, kind, bookingId, farmerName, villageName, startsAt, endsAt, travelMinutes, note }], operatorBlocks: [{ id, operatorId, operatorName, kind, bookingId, startsAt, endsAt, note }] }`. Cancelled blocks are left out.

### PATCH /bookings/:id

Body: any of `preferredDate` (`YYYY-MM-DD`), `crop` (`soybean`, `wheat` or `other`) and `estimatedQuantity` (0.5 or more), at least one. Corrects what the farmer asked for on a booking that has not started (`queued` or `scheduled`); the slot is changed with reschedule. A new `preferredDate` must fall inside a season (`400 NO_SEASON`) and moves the booking to that season; the agreed rate stays. A booking that already has a slot keeps its day (`409 USE_RESCHEDULE`): move the job instead. Names only the fields that were sent in the `audit_log` entry `booking_edited`. Returns `{ bookingId, status }`. `409 JOB_STARTED` once the job has started, `409 ALREADY_CANCELLED`, `404` for an unknown booking.

### POST /bookings/:id/cancel

Body: `{ reason }` (at least 5 characters). Cancels a booking that has not started: the database frees its machine and operator blocks, the reason is saved on the booking and the staff member and reason are written to `audit_log`. Returns `{ bookingId, status: "cancelled" }`. `409 JOB_STARTED` once the job is in progress or has a job card, `409 ALREADY_CANCELLED`. No fee is charged for cancelling (rain or otherwise) until the owner decides a rule.

### POST /bookings/:id/reschedule

Body: `{ slot: { startsAt, hours }, reason? }`. Moves a scheduled booking, or places a queued one, in one transaction. The old blocks are marked cancelled (kept as history) and new ones are booked with the same rules as `POST /bookings`. If the new slot is refused (`409 SLOT_NOT_FREE` and the other booking errors) nothing changes. The farmer gets the booking-confirmed text in the outbox. Returns `{ id, status, blocks, operatorId }`. `409 JOB_STARTED` once the job has begun.

### GET /operators

Query: `q` (part of the name), `page`, `pageSize`. Returns an offset page of active operators by name: `{ id, fullName, phone }`.

### POST /operators/:id/leave

Body: `{ from, to, note?, reassign? }`. Puts leave on the operator's calendar, so the database refuses any booking over it. If the operator already has jobs in that time the answer is `409 OPERATOR_HAS_JOBS` naming the bookings. With `reassign: true` each job goes to another free operator, and `409 NO_REPLACEMENT_OPERATOR` (nothing saved) if one cannot be found. Returns `201 { leaveId, operatorId, reassigned: [{ bookingId, toOperatorId }] }`.

### POST /machines/:id/breakdown

Body: `{ description, startsAt?, hours? }` (starts now, 24 hours by default, at most 240). Records a breakdown in the workshop log and blocks the machine's calendar. Every booked job in that time moves to a free machine of the same type for the same hours (and the farmer gets the breakdown text in the outbox); a job with no replacement goes back in the queue at its original place and is listed in `backInQueue`. Both lists name the farmer and their phone, so staff can call. Every active owner and staff member gets the `breakdown_alert` text in English, naming the machine, the village of its last job that day (or the yard), what broke and the engine hours, once per breakdown. Returns `201 { maintenanceEventId, machine, from, to, moved, backInQueue, alerted }`, where `alerted` counts those alerts. `409 JOB_IN_PROGRESS` if the machine is in the middle of a job.

Messages are queued in `notification_outbox`; sending them is issue #12. Cancel and reschedule send `schedule.changed` and `queue.changed`, leave and breakdown send the same (breakdown also sends `outbox.changed`), on `GET /events`.

Creating a booking sends `schedule.changed` (scheduled) or `queue.changed` (queued), and a queue jump sends `queue.changed`, on `GET /events`.

### Farmers

Every farmers response sends `Cache-Control: no-store`, because it holds phone numbers and balances. Operators and partners get `403`.

**`GET /farmers?q=&villageId=&login=&sort=&page=&pageSize=`** returns an offset page of `{ id, fullName, phone, villageId, villageName, villageNameHi }`. `q` (at least 2 characters) matches the name or village anywhere in the text, and the phone from its start, so "9811" finds the number. `login=waiting` keeps only farmers who signed up and wait for the office to call. `sort` is `name` (default) or `newest`; ties are broken by id, so pages never skip or repeat a farmer.

**`PATCH /farmers/:id`** (owner, staff) with any of `{ fullName, phone, villageId, preferredLanguage }`, at least one, corrects a farmer and returns the profile. A phone already in use gives `409 PHONE_TAKEN` on `phone`. If the farmer has a login, its name and number follow, and a new number ends their open sessions. The `audit_log` entry `farmer_updated` names only the fields that changed. A farmer's profile `bookings.recent` items also carry `slot`, `priority`, `crop` and `estimatedQuantity`, so the office can edit or cancel from there.

**`POST /farmers`** with `{ fullName, phone, villageId, farmerGroupId?, preferredLanguage? }` returns `201` and the new farmer's profile. An existing phone number gives `409 PHONE_TAKEN` on `phone`; an unknown village gives `400 BAD_VILLAGE` on `villageId`.

**`GET /farmers/:id`** returns the profile: the list fields plus `preferredLanguage`, `groupName`, `createdAt`, `fieldCount`, `khata` (`totalBilled`, `totalPaid`, `balanceDue`, `oldestDueOn`, from the `farmer_balance` view), `bookings` (`total` and the 10 most recent; `fieldLabel` is `null` for a take-home tool booking, which has no field) and `toolsOut` (open checkouts, at most 10). `404` when the farmer does not exist.

**`GET /villages?q=&page=&pageSize=`** returns an offset page of `{ id, name, nameHi, districtName }` for the village pickers, ordered by name. `q` (two or more letters) matches the English or Hindi name, and `%` and `_` are searched as text. Open to everyone: names are public reference data, and a farmer picks their village before they have a login.

**`GET /villages/lookup?q=`** searches OpenStreetMap for villages, hamlets and towns in India that are not saved yet, for the farmer form. `q` is 2 to 60 characters. Returns `{ available, items }`, at most 8 items of `{ key, name, districtId, districtName, stateName, latitude, longitude }`. `districtId` is set when the place is in one of our districts (matched by name) and is `null` otherwise; those come last and can't be saved. Places already in the `village` table are left out, because `GET /villages` lists them. The API calls Photon (`PLACE_SEARCH_URL`), never the browser: answers are cached for a day and calls are at least a second apart. When the search is switched off (`PLACE_SEARCH_URL=` empty), slow (over 4 seconds), busy or failing, the answer is `200` with `{ available: false, items: [] }`, so the picker keeps working from our own villages. Staff and the owner only; `Cache-Control: no-store`.

**`POST /villages`** with `{ name, districtId, latitude, longitude }` saves a place picked from the map as a village and returns `201` with `{ id, name, nameHi, districtName }`. If the district already has a village with that name (in any case), it returns `200` with that village instead of a second one. A district we don't serve gives `400 BAD_DISTRICT` on `districtId`; coordinates outside India give `400` on `latitude` or `longitude`. Staff and the owner only.

**`GET /farmers/:id/fields?page=&pageSize=`** returns an offset page of `{ id, villageId, label, areaAcres, enteredArea, enteredUnit }`.

**`POST /farmers/:id/fields`** with `{ villageId, label, enteredArea, enteredUnit }` (`acre` or `bigha`) returns `201` and the saved field. The area is saved once in acres, converted with the village's district `acres_per_bigha`, and the entered size and unit are kept: `12` bigha in Indore saves as `"3.00"` acres. A result over 500 acres, or under 0.01 acre, gives `400 BAD_AREA` on `enteredArea`. A second field with the same name for one farmer gives `409 FIELD_NAME_TAKEN` on `label`.

Every change sends the live event `farmer.changed` with `{ id }`.

### Operator's day and job cards

An operator only ever sees and changes their own jobs: for another operator's job or card the answer is `404`, never "not yours". Responses send `Cache-Control: no-store`. Meters (`"1204.5"`), areas, litres and amounts are exact decimal text.
**`GET /jobs?date=&operatorId=&page=&pageSize=`** returns an offset page of an operator's jobs for one business day (IST; today when `date` is left out), earliest first, from the `operator_job` view: `{ bookingId, operatorId, startsAt, endsAt, farmerName, farmerPhone, fieldLabel, areaAcres, villageName, serviceName, billingUnit, machineId, machineCode, machineEngineHours, jobCardId, hourMeterStart, stage }`. `hourMeterStart` is the job card's start reading once the job has started (null before), so a phone that saved the day can finish the job without signal. `stage` is `not_started`, `working`, `finished` (waiting for the farmer) or `confirmed`. An operator always gets their own day; staff and the owner see every operator, or one with `operatorId`.
**`POST /job-cards`** with `{ bookingId, hourMeterStart, startedAt? }` starts the job on the machine of its schedule and returns `201` and the job card. `startedAt` is when the operator really started (an ISO time with a zone; now when left out); a time more than 5 minutes ahead or 7 days ago gives `400 BAD_START_TIME`. The booking becomes `in_progress`, and `completed` when the job finishes. A job already started gives `409 JOB_STARTED`. `clientUuid` (a UUID the phone makes) is for starts saved without signal: sending the same one again for the same job returns the same card (`200`, nothing is added), and a UUID already used for another job gives `409 CLIENT_UUID_TAKEN`. It needs the `client_uuid` column on `job_card` (issue #4, PR #46).
**`POST /job-cards/:id/finish`** with `{ hourMeterEnd, endedAt?, downtimeMinutes?, downtimeReason?, areaCoveredAcres }` finishes the job once. Stuck time needs a reason (on `downtimeReason`). The database refuses an end reading that adds more meter hours than the job can believably have run, a typing slip (`400 METER_IMPLAUSIBLE`): up to 1.5 times the larger of the clock time and the hours booked for the machine, plus one hour. The meter is what the operator reads, so a job finished with the allocated end time and a true reading passes; the office corrects a card that is right but over the limit or stuck time longer than the meter hours (`400 DOWNTIME_TOO_LONG`); an end reading below the start gives `400 METER_ORDER`. A finished or confirmed job gives `409`.
**`POST /job-cards/:id/photos`** takes `multipart/form-data` with one file in the part `photo` (JPEG, PNG or WebP, at most 5 MB, nothing else in the form) and adds it to the job card. It answers `201` with `{ id, jobCardId, takenAt }`. The type comes from the file's first bytes, not its name: anything else gives `400 BAD_PHOTO`, and a larger file `413 TOO_LARGE`. A job card holds at most 10 photos (`409 TOO_MANY_PHOTOS`), and none can be added once the farmer confirmed (`409 JOB_CONFIRMED`). The first photo is the card's evidence (`job_card.finished_field_photo_path`), which the database needs before a confirmation. **`GET /job-cards/:id/photos`** lists them as a page, oldest first, and **`GET /job-cards/:id/photos/:photoId/file`** returns one image. An operator reads only their own cards' photos.

**`DELETE /job-cards/:id/photos/:photoId`** lets the operator remove a photo they added by mistake and answers `204`. Once the farmer has confirmed (`409 JOB_CONFIRMED`) or disputed the job (`409 JOB_DISPUTED`), nothing can be removed: the photos are the evidence the office judges; another operator's card or an unknown photo gives `404`. In one transaction the row is deleted, the card's evidence moves to its next photo (or to none), and a `job_photo_removed` row is written to `audit_log`; the file is deleted afterwards. A card with no photo cannot be confirmed (`confirm_needs_evidence`), so removing the last photo means adding another before the farmer confirms.
**`POST /job-cards/:id/confirm`** records the farmer's confirmation, given on the operator's phone or to the office, who confirm for the farmer on the finished-jobs screen (owner and staff may call it too). Who confirmed or disputed, and in which role, is written to `audit_log` (`job_confirmed`, `job_disputed`) in the same transaction. It needs end readings and a photo first (`400 EVIDENCE_MISSING`). **`POST /job-cards/:id/dispute`** (same callers) with `{ note }` records what the farmer disagrees with, and the job stays unconfirmed. A job that is not finished gets `409 JOB_NOT_FINISHED`.
A job card is `{ id, bookingId, machineId, machineCode, operatorId, startedAt, endedAt, hourMeterStart, hourMeterEnd, downtimeMinutes, downtimeReason, areaCoveredAcres, hasPhoto, farmerConfirmedAt, farmerDisputeNote, billableQuantity, billingUnit, quotedRate }`. A dispute note stays on the card after the farmer later confirms. `billableQuantity` appears once the farmer has confirmed, from the `job_card_billable` view: a 4.5-hour meter difference with 60 minutes stuck gives `"3.50"` hours at `"1000.00"`.
**`POST /field-cash`** with `{ jobCardId, amount }` records cash the operator took from the farmer on site. **`GET /field-cash`** lists cash still with operators, oldest first, and **`POST /field-cash/:id/handover`** marks it handed over to the signed-in office user (`409 CASH_HANDED_OVER` if it already was). This is not a payment and does not change khata.
**`POST /fuel`** with `{ machineId, jobCardId?, litres, amount, engineHoursAtFill }` logs a diesel fill. An operator must give their own job card, and its machine must match (`400 WRONG_MACHINE`); staff may log any fill. **`GET /fuel?machineId=&page=&pageSize=`** lists fills, newest first, for staff and the owner.
Live events: `job-card.changed` (`{ id, bookingId }`), `field-cash.changed` and `fuel.changed` (`{ id }`).

### GET /tools/available

Lists tools that can go out now: in use, take-home, not damaged or lost, and with nobody. **Auth:** owner, staff.

**Query:** `page`, `pageSize` and optional `q` (tool code, at least 2 characters).

**Response `200`:** `{ items, total, page, pageSize, pages }`. Each item is `{ id, code, kind, condition, depositAmount }`. The checkout checks again, so a tool taken meanwhile is still refused.

### GET /tools/:id/quote

Says what lending this tool to this farmer until then comes to, before it goes out (issue #89). **Auth:** owner, staff.

**Query:** `farmerId` and `dueBackAt` (ISO time with an offset).

**Response `200`:** `{ dailyRate, hireDays, hireAmount, depositAmount }`. `hireAmount` is billed to the khata when the tool comes back; `depositAmount` is taken now. The days and the amount are worked out in SQL with the same rule as the checkout.

**Errors:** the same as `POST /tool-checkouts`.

### GET /tool-checkouts

Lists checked-out tools by due time; returned ones, newest first. **Auth:** owner, staff.

**Query**

| Param | Type | Rules |
| `page` | number | Default 1 |
| `pageSize` | number | Default 20, at most 100 |
| `q` | string | Optional tool code or farmer name, at least 2 characters |
| `status` | string | `out` by default; `overdue` or `returned` |

**Response `200`:** `{ items, total, page, pageSize, pages }`. Each item includes the farmer and tool, checkout conditions, return time, the farmer's phone, the hire (`hireDays`, `hireAmount`), settlement fields from `tool_checkout_settlement`, how the deposit was paid and the refund handed back (`depositMethod`, `depositReference`, `refundMethod`, `refundReference`), the checklist (`inspection`: `{ stage, item, isOk, note }`, `out` first), and the bill made on return (`invoiceId`, `invoiceNo`).

### POST /tool-checkouts

Checks out an active take-home tool. **Auth:** owner, staff.

**Request:** `{ "toolId": 1, "farmerId": 1, "bookingId": 1, "dueBackAt": "2026-12-22T12:00:00+05:30", "conditionOut": "good", "inspection": [{ "item": "body", "isOk": true }, …], "depositMethod": "upi", "depositReference": "UTR555" }`. `bookingId` is optional and, when present, must belong to the farmer. `conditionOut` is `good` or `worn`.

`inspection` lists every item of the checklist once (`body`, `blade_nozzle`, `tank_hose`, `accessories`, `clean`); an item that is not fine needs a `note`. `depositMethod` is `cash` (the default), `upi` or `bank_transfer`; UPI needs `depositReference`. A tool that takes no deposit keeps no method. The checklist and an `audit_log` row (`tool_checkout.lend`) are written in the same transaction.

The API snapshots the current group rate (then the standard rate) and the rental service deposit. The partial unique index prevents a second open checkout for the same tool.

**Response `201`:** the checkout and current settlement view, including the due time, daily rate, deposit and overdue status.

**Errors:** `400` malformed fields or due time not in the future · `401` not signed in · `403` wrong role · `404` tool/farmer/booking not found · `409` tool already out (`TOOL_OUT`); inactive, damaged, lost or not take-home (`TOOL_UNAVAILABLE`); or no current rate (`RATE_NOT_FOUND`).

### GET /tool-checkouts/:id/settlement

Returns the checkout and database-calculated settlement. **Auth:** owner, staff.

**Response `200`:** includes `lateDays`, `lateFee`, `damageCharge`, `depositAmount`, `refundDue` and `shortfallToKhata`. The view is the source of truth for settlement and overdue calculations.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` checkout not found.

### POST /tool-checkouts/:id/return

Checks a tool back in and records its return condition. **Auth:** owner, staff.

**Request:** `{ "conditionIn": "damaged", "damageNote": "Cracked tank", "damageCharge": "400.00", "inspection": [ … ], "refundMethod": "cash" }`. Conditions are `good`, `worn`, `damaged` or `lost`. Explain each damage charge; `damaged` and `lost` returns require a positive charge and a note. `inspection` follows the same rules as at check-out. `refundMethod` (`cash` by default) and `refundReference` (needed for UPI) say how the rest of the deposit is handed back; they are kept only when the refund is above ₹0.

In one transaction the API locks the checkout, calculates the deposit refund using the database settlement rule, saves the return checklist, updates the tool's current condition, writes `audit_log` (`tool_checkout.return`) and bills the farmer. The bill has one line for the hire (the days agreed at checkout × the daily rate) and, when late days and damage cost more than the deposit, one line for the shortfall. What the deposit covers is kept from the deposit and is not billed. Publishes `tools.changed` and `invoice.created`.

**Response `200`:** the updated checkout and settlement.

**Errors:** `400` invalid fields · `401` not signed in · `403` wrong role · `404` checkout not found · `409` already returned.

Staff remind the holder of a late tool with `POST /tool-checkouts/:id/reminder` (see Billing, payments and khata).

### Outbox

We send no SMS or WhatsApp ourselves. A module that wants to tell a farmer something calls `outbox.queue()`, which fills a stored `message_template` in the farmer's language and leaves the text here. Staff pass each message on and mark it. Every outbox response sends `Cache-Control: no-store`.
**`GET /outbox?status=&limit=&cursor=`** returns a cursor page, newest first: `{ items, nextCursor }`, where an item is `{ id, toPhone, templateCode, language, body, status, createdAt, sentAt }`. `status` is `queued` (default), `sent` or `failed`. Send the previous `nextCursor` to get the next page; a cursor this server did not make gives `400 BAD_CURSOR`.
**`POST /outbox/:id/sent`** and **`POST /outbox/:id/failed`** return `204` and move a queued message to that status (a sent message also gets `sentAt`). A message that does not exist gives `404`; one that is already sent or failed gives `409 OUTBOX_HANDLED`.
Every change sends the live event `outbox.changed`, with `{ id }` when one message changed.

### Requests

Calls, missed calls, voice notes and walk-ins wait here until staff call the farmer back. Every response sends `Cache-Control: no-store`.

**`GET /requests?status=&channel=&page=&pageSize=`** returns an offset page, **oldest first** (the farmer who called first is served first), of `{ id, channel, callerPhone, farmerId, farmerName, serviceName, note, receivedAt, status, handledAt }`. `status` is `new` (default), `called_back`, `booked` or `declined`; `channel` is optional.

**`POST /requests/missed-call`** with `{ phone, calledAt? }` logs a missed call and returns `{ request, merged }`. `calledAt` is when the call came in (an ISO time with a zone); left out, it means now. A time more than 5 minutes ahead or more than 7 days ago gives `400 BAD_CALL_TIME` on `calledAt`. A repeat of the **same kind of contact** from a number that already has an open request does not start another: it **joins** that request, which keeps the earliest time, adds a new note, and fills a blank service but never replaces one. A contact from another source (a voice note after a missed call, or a walk-in) or for a different service is its own request, so no service, source or time is lost, and the answer is `200` with `merged: true` (`201` and `merged: false` when a new request started). Ten calls at the same moment still make one request.

**`POST /requests`** with `{ channel, callerPhone, rentalServiceId?, note? }` logs a call, voice note or walk-in the same way (`channel` is `call`, `whatsapp_voice` or `walk_in`). A note on a repeat contact is added to the request's note.

**`POST /requests/:id/call-back`** with `{ fullName?, villageId? }` records that staff called the farmer back. It uses the farmer who owns the caller's number; when there is none it needs both `fullName` and `villageId` (`400 FARMER_NEEDED` otherwise) and creates the farmer. It returns the request as `called_back` with `farmerId` set, and the screen then moves on to a booking. A request that is no longer `new` gives `409 REQUEST_HANDLED`; the person who handled it is recorded from the sign-in, never from the body.

**`POST /requests/straw-reaper-offer`** with `{ bookingId }` follows a finished harvest (PS-22). It starts a `system_followup` request for the straw reaper, linked to the harvest by `parent_booking_id`, and queues the `straw_reaper_offer` message in the farmer's language. It answers `201 { request, created: true }`, or `200` with `created: false` when the harvest already has its follow-up; nothing is sent twice. A booking that is not a combine harvester job gives `409 NOT_A_HARVEST`, a harvest whose job card has no end time `409 HARVEST_NOT_FINISHED`, a database with no `straw_reaper` service `409 NO_STRAW_REAPER`, an unknown booking `404`. The job-cards module calls the same service method when a harvest job finishes.

Every change sends the live event `request.changed` with `{ id }`.

### Machinery: the fleet and its service

Every response sends `Cache-Control: no-store`: meters and service hours change as jobs finish. Owner and staff only; an operator gets `403`.

**`GET /machine-types`** returns every kind of machine for the picker: `{ id, code, name, hasEngine, serviceIntervalHours }`. `serviceIntervalHours` is the usual interval for the type and is `null` for an implement.

**`GET /machines?q=&machineTypeId=&status=&page=&pageSize=`** returns an offset page of machines, those due for a service first, then by code: `{ id, code, machineTypeId, machineType, hasEngine, makeModel, purchasedOn, purchaseCost, status, engineHours, serviceIntervalHours, hasOwnInterval, hoursSinceService, hoursLeft, isDue }`. `q` matches the code or make and model. For an implement, `engineHours`, `serviceIntervalHours` and `hoursSinceService` are `null`. `serviceIntervalHours` is the interval that applies (the machine's own, else its type's); `hasOwnInterval` says which. `hoursLeft` counts hours already booked.

**`POST /machines`** adds a machine and returns `201` with it. Body: `{ code, machineTypeId, makeModel?, purchasedOn?, purchaseCost?, engineHours?, lastServiceEngineHours?, serviceIntervalHours? }`. The code is upper-cased, 2 to 20 letters, digits or dashes, and unique (`409 MACHINE_CODE_TAKEN`). Left out, `engineHours` is 0 and `lastServiceEngineHours` is the meter now, so a new machine starts freshly serviced; the last service cannot be after the meter. `serviceIntervalHours` (1 to 5000) left out means the machine type's interval. An implement may not have `engineHours`, `lastServiceEngineHours` or `serviceIntervalHours` (`400 NO_ENGINE`). An unknown machine type gives `400 BAD_MACHINE_TYPE`. Sends `machine.changed` with `{ id }`.

**`GET /machines/:id`** returns one machine, or `404`.

**`PATCH /machines/:id`** changes only the fields sent: `makeModel`, `purchasedOn`, `purchaseCost`, `serviceIntervalHours`. `null` or an empty box clears a field; clearing `serviceIntervalHours` puts the machine back on its type's interval. The code, type and meter are not changed here (the meter moves with job cards). Sends `machine.changed`.

**`POST /machines/:id/service`** with `{ engineHours?, note? }` records a service that has just been done and returns `201` with the machine. `engineHours` is the meter at the service (left out: the meter now); it must be between the last service and the meter (`400 SERVICE_READING`). In one transaction it adds a `service` block to the machine calendar for the hour before and a finished `scheduled_service` maintenance event by the signed-in user, which moves the machine's last service up, so `hoursSinceService` starts again from the meter. An implement gives `409 NO_ENGINE`, a retired machine `409 MACHINE_RETIRED`, an unknown machine `404`. Sends `machine.changed`.

### Workshop: service due

The response sends `Cache-Control: no-store`: service hours change as jobs finish.

**`GET /machines/service-due?dueOnly=&page=&pageSize=`** returns an offset page of engines, the fewest hours left first: `{ machineId, code, machineType, status, engineHours, serviceIntervalHours, hoursSinceService, hoursOverdue, isDue, plannedHours, hoursLeft }`. The numbers come from the `machine_service_due` and `machine_service_budget` views, as decimal strings; `hoursLeft` counts hours already booked. `dueOnly=true` lists only engines at or past their service (CH-01 and CH-02 at 80 hours overdue in the demo data); `dueOnly` accepts only `true` or `false`.

### Workshop: spare parts

**`GET /spare-parts?reorderOnly=&q=&page=&pageSize=`** returns an offset page, parts to reorder first, then by part number: `{ id, partNo, name, machineType, onHand, reorderLevel, needsReorder, unitCost }`. Stock is the sum of movements (the `spare_part_stock` view). `q` matches the part number or name; `reorderOnly=true` lists only parts at or below their reorder level.

**`POST /spare-parts/:id/purchases`** with `{ quantity, unitCost }` records parts that arrived (a `purchase` movement, by the signed-in user) and returns `201` with the part and its new stock. `quantity` is a whole number from 1 to 1000; `unitCost` has up to 2 decimals. An unknown part gives `404`. Sends `parts.changed` with `{ id }`.

### Owner dashboard

The owner's numbers for a period (PS-29). Only the owner may call these; every response sends `Cache-Control: no-store`, because it is money. Amounts and hours are decimal strings, calculated in SQL by `machine_profit_between` (migration `0007`) and `dues_by_village`.

`period` is `today` (the default), `week` (the last 7 days, today included) or `season`. A season without `seasonId` is the season running today, or the latest one that has started. Days are calendar days in India. An unknown `seasonId`, or a season period before any season has started, gives `404 SEASON_NOT_FOUND`.

**`GET /dashboard?period=&seasonId=`** returns `{ range, seasons, income, runningCost, profit, bookedHours, jobs, machines, idleMachines, amountOwed, farmersOwing, villagesOwing }`. `range` is `{ period, from, until, season }`; `seasons` lists the six latest seasons that have started, for the picker. `runningCost` is diesel, repairs and other machine costs. A machine is idle when it has no job on the calendar and no meter hours in the period; retired machines are left out of `machines` and `idleMachines`. The dues are today's khata, whatever the period.

**`GET /dashboard/machines?period=&seasonId=&idleOnly=&page=&pageSize=`** returns an offset page of `{ id, code, machineType, status, income, dieselCost, repairCost, otherCost, profit, hoursWorked, bookedHours, jobs }`, the highest profit first. `hoursWorked` is engine meter hours (0 for an implement); `bookedHours` is job time on the calendar, travel left out. `idleOnly=true` lists only idle machines.

**`GET /dashboard/dues?page=&pageSize=`** returns an offset page of villages that owe money, the largest amount first: `{ id, name, nameHi, farmersOwing, amountOwed }`.

### Partners: sign-up, equipment and wallet

Partners own machines and lend them through us (issue #73, migration `0010`). Every response sends `Cache-Control: no-store`: listings and wallets are personal data and money. Amounts are decimal strings calculated in SQL by the `partner_wallet_line` and `partner_wallet` views.

**`POST /auth/register`** (no sign-in) with `{ fullName, phone, password, villageId?, upiId? }` creates a `partner` user, signs them in with the session cookie, and returns `201` with `{ id, fullName, role }`. The password has 8 to 72 characters; the UPI id looks like `name@bank`. A phone that already has an account gives `409 PHONE_TAKEN`. Five sign-ups per address per hour, then `429 TOO_MANY_TRIES` with `Retry-After`. The partner then signs in on `POST /auth/login` like everyone else.

The `/partner/...` routes are for the signed-in partner only (others get `403`), and only ever show that partner's own rows:

- **`GET /partner/machine-types`**: the machine types for the listing form, as `GET /machine-types` returns them.
- **`GET /partner/equipment?status=&page=&pageSize=`**: an offset page of their listings, newest first: `{ id, partnerId, partnerName, machineTypeId, machineType, makeModel, quantity, purchaseYear, registrationNo, condition, engineHours, lastServiceOn, lastServiceEngineHours, notes, status, sharePercent, rejectReason, createdAt, reviewedAt, machineCodes }`. `machineCodes` are the machines an approved listing became.
- **`POST /partner/equipment`** with `{ machineTypeId, makeModel, quantity, condition, purchaseYear?, registrationNo?, engineHours?, lastServiceOn?, lastServiceEngineHours?, notes? }` lists equipment as `pending` and returns `201`. `quantity` is 1 to 20; `condition` is `new`, `good`, `fair` or `needs_repair`. The meter and last service are for an engine only (`400 NO_ENGINE`); the last service cannot be past the meter or in the future. Sends `partner_equipment.changed`.
- **`GET /partner/wallet`**: `{ earned, paidOut, balance }`.
- **`GET /partner/wallet/lines?page=&pageSize=`**: an offset page of bill lines their machines earned from, newest first: `{ invoiceLineId, invoiceNo, issuedOn, machineCode, description, lineAmount, machines, sharePercent, partnerAmount }`. A job done by several machines splits its line evenly between them (`machines`); the partner earns `sharePercent` of their machine's part. A void bill earns nothing.
- **`GET /partner/payouts?page=&pageSize=`**: an offset page of `{ id, amount, paidOn, method, reference }`, newest first.

The office routes are for the owner and staff:

- **`GET /partner-equipment?status=&page=&pageSize=`**: every partner's listings, the oldest first, in the shape above.
- **`POST /partner-equipment/:id/approve`** with `{ sharePercent }` (a whole number, 1 to 100) approves a pending listing. In one transaction it adds one machine per unit with the next free codes of its type (`TR-09`, `TR-10`), starting at the listing's meter and last service, so the units can be booked at once; it also writes `audit_log`. Returns the listing with its `machineCodes`. Sends `partner_equipment.changed` and `machine.changed`.
- **`POST /partner-equipment/:id/reject`** with `{ reason }` (3 to 300 characters) rejects a pending listing; the partner sees the reason. Writes `audit_log`.
- Both answer `404` for an unknown listing and `409 ALREADY_REVIEWED` for one already approved or rejected; the database also refuses any later change (`equipment_review_is_final`).
- **`GET /partners?q=&page=&pageSize=`**: an offset page of partners, the largest balance first: `{ id, fullName, phone, village, upiId, isActive, earned, paidOut, balance }`. `q` matches the name or phone.
- **`POST /partners/:id/payouts`** with `{ amount, paidOn, method, reference? }` records money paid to the partner and returns `201` with the wallet after it. `method` is `cash`, `upi` or `bank_transfer`; anything but cash needs a reference. More than the balance gives `409 OVER_BALANCE`, checked with the partner locked so two payouts cannot overdraw. Writes `audit_log` and sends `partner_wallet.changed`.

### Sign-up requests (staff and operators)

Anyone can ask for a staff or operator account, but asking never gives access: the request waits for the owner (migration `0015`). Nobody can prove on a form that a phone is theirs, so a request carries no password: the owner calls the number to check it is the right person and sets the password when approving. Farmers and partners keep signing up directly (`POST /auth/farmer-signup`, `POST /auth/register`).

- **`POST /auth/request-access`** (no sign-in) with `{ fullName, phone, role }`, where `role` is `staff` or `operator` (any other role is `400`). Saves a request, starts no session and returns `202` with `{ status: "pending" }`. The answer is the same when the phone already has an account or a waiting request: nothing is saved and nothing is said, so the page cannot be used to find out who has an account. Five requests per address per hour (`429 TOO_MANY_TRIES`); at most 200 requests wait at once (`503 SIGNUPS_FULL`).
- Every route below is owner only (staff and operators get `403`) and sends `Cache-Control: no-store`.
- **`GET /signup-requests?status=&page=&pageSize=`**: an offset page of requests, `{ id, fullName, phone, role, status, hourlyWage, rejectReason, reviewedBy, reviewedAt, createdAt }`. Waiting requests come oldest first, other lists newest first.
- **`POST /signup-requests/:id/approve`** with `{ password, hourlyWage? }` creates the login with that password (8 to 72 characters, stored hashed) and marks the request approved in one transaction, and writes `audit_log`. An operator needs `hourlyWage` (above 0, at most 9999.99; `400` on that field without it); staff ignore it. Returns the request, never the password. The owner gives the password to the person on the call, and they sign in on `POST /auth/login`.
- **`POST /signup-requests/:id/reject`** with `{ reason }` (3 to 300 characters) rejects a waiting request and writes `audit_log`. The same phone can ask again afterwards.
- Both answer `404` for an unknown request and `409 ALREADY_REVIEWED` for one already decided; the database also refuses any later change.
- Live event: `signup_request.changed` (`{ id }`, or `{}` for a new request) goes to the owner's screens.

### Read-only share links

The owner shares one report with someone who has no login (PS-30, issue #71). The `report_share` table is from migration `0001`; no migration was needed. Every response sends `Cache-Control: no-store`.

**`POST /dashboard/shares`** (owner only) with `{ report?, days }` makes a link and returns `201` with `{ token, report, createdAt, expiresAt }`. `report` is `owner_summary` (the default), `machine_profit` or `dues_by_village`; `days` is 1 to 30. The link is the page `/share/<token>`. It writes `audit_log` (`report_share.create`).

**`GET /dashboard/shares?page=&pageSize=`** (owner only) returns an offset page of the links that still work, newest first.

**`DELETE /dashboard/shares/:token`** (owner only) revokes a link at once and returns `204`; an unknown link gives `404`. It writes `audit_log` (`report_share.revoke`).

The shared routes need no sign-in and also send `Referrer-Policy: no-referrer`, so the token does not leak to other sites. They always cover the season running today, and show only what the report allows:

- **`GET /shared/:token`**: `{ report, expiresAt, summary }`. `summary` is the `GET /dashboard?period=season` answer for `owner_summary`, and `null` for the other reports.
- **`GET /shared/:token/machines?page=&pageSize=`**: the `GET /dashboard/machines` page, for `owner_summary` and `machine_profit`.
- **`GET /shared/:token/dues?page=&pageSize=`**: the `GET /dashboard/dues` page, for `owner_summary` and `dues_by_village`.

They show totals by machine and by village only, never farmer names or phone numbers. A link that is unknown, malformed, expired, revoked, or asked for a part its report does not show gets the same `404 LINK_NOT_FOUND`, so the answer never tells a guesser which links exist.

## Errors from database rules

The error handler (`apps/api/src/lib/db-errors.ts`) maps each constraint name to one message and code. `machine_within_service_hours` returns `409` with code `MACHINE_SERVICE_DUE` and the database's sentence, for example "TR-03 has 1 h left before its service; this job needs 3 h".

## Billing, payments and khata

| Method | Path                           | Auth         | Refs         |
| ------ | ------------------------------ | ------------ | ------------ |
| GET    | `/invoices`                    | owner, staff | PS-23        |
| POST   | `/invoices`                    | owner, staff | PS-23, PS-25 |
| GET    | `/invoices/:id`                | owner, staff | PS-23        |
| GET    | `/invoices/:id/print`          | owner, staff | PS-23, PS-25 |
| GET    | `/payments`                    | owner, staff | PS-24        |
| POST   | `/payments`                    | owner, staff | PS-24        |
| GET    | `/my/invoices/:id`             | farmer       | PS-23        |
| GET    | `/my/payments/due`             | farmer       | PS-24        |
| GET    | `/my/payments`                 | farmer       | PS-24        |
| POST   | `/my/payments`                 | farmer       | PS-24        |
| GET    | `/payment-claims`              | owner, staff | PS-24        |
| POST   | `/payment-claims/:id/accept`   | owner, staff | PS-24        |
| POST   | `/payment-claims/:id/reject`   | owner, staff | PS-24        |
| GET    | `/khata`                       | owner, staff | PS-23, PS-24 |
| GET    | `/khata/:farmerId`             | owner, staff | PS-23, PS-24 |
| POST   | `/khata/:farmerId/reminder`    | owner, staff | PS-24        |
| POST   | `/tool-checkouts/:id/reminder` | owner, staff | PS-18        |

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

**Errors:** `400` invalid amount, method or UPI reference, or an unknown farmer (`UNKNOWN_FARMER`) · `401` not signed in · `403` wrong role · `409` the UPI reference was already recorded (`REFERENCE_USED`; spaces and letter case are ignored).

### GET /payments

Lists receipts newest first using a stable cursor. **Auth:** owner, staff. Refs: PS-24.

**Query:** `limit` (default 20, maximum 100), optional opaque `cursor`, optional `farmerId`.

**Response `200`:** `{ items, nextCursor }`. Each item has receipt time, farmer, amount, method, reference and receiving staff member. `nextCursor` is `null` after the last page.

### Payments a farmer reports

After the office bills a confirmed job, the farmer sees the bill, pays in their own UPI app and reports the amount and reference. The report is a claim: it changes nothing in the khata until the owner or staff accept it. The API never moves money and calls no payment service. Refs: PS-23, PS-24.

**`GET /my/invoices/:id`** (farmer) returns `{ id, invoiceNo, issuedOn, dueOn, total, lines }`. Another farmer's bill, or a void one, is `404`. The job card gives the farmer its `invoiceId`.

**`GET /my/payments/due`** (farmer) returns `{ balanceDue, pending, payable }` as decimal strings: the khata balance, what waits for the office, and what is left to pay. A report whose transfer the office has already recorded for this farmer is not in `pending`, because the khata counts it.

**`GET /my/payments?status=&page=&pageSize=`** (farmer) returns an offset page of the farmer's own reports, newest first: `{ id, farmerId, farmerName, farmerPhone, amount, reference, status, submittedAt, reviewedAt, reviewedByName, rejectReason }`. `status` is `pending`, `accepted` or `rejected`.

**`POST /my/payments`** (farmer) with `{ amount, reference }` saves a pending report and returns `201`. The reference is 6 to 35 letters and digits, stored in capitals without spaces. An amount above `payable` gives `400 MORE_THAN_DUE` on `amount`; a reference already reported (even if rejected) or recorded gives `409 REFERENCE_USED` on `reference`.

**`GET /payment-claims?status=&page=&pageSize=`** (owner, staff) returns an offset page of every farmer's reports; pending ones come oldest first.

**`POST /payment-claims/:id/accept`** (owner, staff) adds one UPI payment to the khata and marks the report accepted, in one transaction, and publishes `payment.recorded`. If the office already recorded that transfer by hand, with the same farmer and amount, the report is linked to that payment and nothing is added. If the amount or the farmer differs, it answers `409 RECORDED_DIFFERENTLY`, which says what is recorded, and the report stays pending to be rejected. **`POST /payment-claims/:id/reject`** with `{ reason }` (5 to 300 characters, shown to the farmer) leaves the khata as it was. A report that was already checked gives `409 ALREADY_REVIEWED`. Both are written to the audit log, and every change publishes `payment-claim.changed`.

### GET /khata

Lists current farmer balances, highest amount due first. **Auth:** owner, staff. Refs: PS-23, PS-24.

**Query:** standard `page` and `pageSize`; optional `q` (farmer name or phone), `villageId`, and `owing=true|false`.

**Response `200`:** `{ items, total, page, pageSize, pages }`, with the farmer's phone and village (`villageName`, `villageNameHi`), and billed, paid and due totals as decimal strings. Balances come from `farmer_balance`.

### GET /khata/:farmerId

Returns one farmer's current balance summary from `farmer_balance`. **Auth:** owner, staff. Refs: PS-23, PS-24.

**Response `200`:** farmer id, name, phone, village, total billed, total paid, balance due and oldest due date. Use the invoice and payment lists with `farmerId` for the itemized ledger.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` farmer not found.

### POST /khata/:farmerId/reminder

Leaves the `dues_reminder` message in the outbox for the farmer, in their language, with the balance from `farmer_balance`. **Auth:** owner, staff. Refs: PS-24. No body.

**Response:** `201 { created: true }`, or `200 { created: false }` when this farmer was already reminded today. The outbox keeps one message per farmer and day in India, also when two people press the button at once. A new message sends `outbox.changed`.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` farmer not found · `409 NOTHING_DUE` the farmer owes nothing.

### POST /tool-checkouts/:id/reminder

Leaves the `tool_overdue` message in the outbox for the farmer who holds a late tool, with the tool, the day it was due and the daily rate. **Auth:** owner, staff. Refs: PS-18. No body.

**Response:** as above, once per checkout and day in India.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` checkout not found · `409 TOOL_NOT_LATE` the tool is back or not due yet.
