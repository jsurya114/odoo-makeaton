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
- CORS: only `WEB_ORIGIN` (default `http://localhost:5173`) gets CORS headers, with credentials so the auth cookie is sent. Preflight allows `GET` and `POST` with `Content-Type` and is cached for 10 minutes. Other origins get no CORS headers.

## Route map

| Method | Path                             | Auth                   | Refs         |
| ------ | -------------------------------- | ---------------------- | ------------ |
| GET    | `/health`                        | none                   | none         |
| POST   | `/auth/login`                    | none                   | none         |
| POST   | `/auth/logout`                   | none                   | none         |
| GET    | `/auth/me`                       | any signed-in user     | none         |
| GET    | `/events`                        | any signed-in user     | none         |
| GET    | `/farmers`                       | owner, staff           | PS-2         |
| POST   | `/farmers`                       | owner, staff           | PS-2         |
| GET    | `/farmers/:id`                   | owner, staff           | PS-2         |
| GET    | `/farmers/:id/fields`            | owner, staff           | PS-2, PS-4   |
| POST   | `/farmers/:id/fields`            | owner, staff           | PS-4         |
| GET    | `/villages`                      | owner, staff           | PS-2         |
| GET    | `/services`                      | owner, staff           | PS-6         |
| GET    | `/availability`                  | owner, staff           | PS-6, PS-7   |
| POST   | `/bookings`                      | owner, staff           | PS-6, PS-7   |
| GET    | `/queue`                         | owner, staff           | PS-8         |
| POST   | `/bookings/:id/queue-jump`       | owner, staff           | PS-8         |
| GET    | `/schedule`                      | owner, staff           | PS-6         |
| POST   | `/bookings/:id/cancel`           | owner, staff           | PS-10        |
| POST   | `/bookings/:id/reschedule`       | owner, staff           | PS-10        |
| POST   | `/operators/:id/leave`           | owner, staff           | PS-7         |
| POST   | `/machines/:id/breakdown`        | owner, staff           | PS-21        |
| GET    | `/tool-checkouts`                | owner, staff           | PS-16, PS-18 |
| POST   | `/tool-checkouts`                | owner, staff           | PS-16        |
| GET    | `/tool-checkouts/:id/settlement` | owner, staff           | PS-17        |
| POST   | `/tool-checkouts/:id/return`     | owner, staff           | PS-16, PS-17 |
| GET    | `/outbox`                        | owner, staff           | PS-5         |
| POST   | `/outbox/:id/sent`               | owner, staff           | PS-5         |
| POST   | `/outbox/:id/failed`             | owner, staff           | PS-5         |
| GET    | `/requests`                      | owner, staff           | PS-1         |
| POST   | `/requests/missed-call`          | owner, staff           | PS-1         |
| POST   | `/requests`                      | owner, staff           | PS-1         |
| POST   | `/requests/:id/call-back`        | owner, staff           | PS-1, PS-2   |
| POST   | `/requests/straw-reaper-offer`   | owner, staff           | PS-22        |
| GET    | `/machines/service-due`          | owner, staff           | PS-19        |
| POST   | `/machines/:id/breakdowns`       | owner, staff           | PS-21        |
| GET    | `/spare-parts`                   | owner, staff           | PS-20        |
| POST   | `/spare-parts/:id/purchases`     | owner, staff           | PS-20        |
| GET    | `/jobs`                          | owner, staff, operator | PS-11        |
| POST   | `/job-cards`                     | operator               | PS-11        |
| GET    | `/job-cards/:id`                 | owner, staff, operator | PS-11        |
| POST   | `/job-cards/:id/finish`          | operator               | PS-11, PS-14 |
| POST   | `/job-cards/:id/photo`           | operator               | PS-12        |
| GET    | `/job-cards/:id/photo`           | owner, staff, operator | PS-12        |
| POST   | `/job-cards/:id/confirm`         | operator               | PS-12        |
| POST   | `/job-cards/:id/dispute`         | operator               | PS-12        |
| POST   | `/field-cash`                    | operator               | none         |
| GET    | `/field-cash`                    | owner, staff           | none         |
| POST   | `/field-cash/:id/handover`       | owner, staff           | none         |
| POST   | `/fuel`                          | owner, staff, operator | PS-15        |
| GET    | `/fuel`                          | owner, staff           | PS-15        |
| GET    | `/tool-checkouts`                | owner, staff           | PS-16, PS-18 |
| POST   | `/tool-checkouts`                | owner, staff           | PS-16        |
| GET    | `/tool-checkouts/:id/settlement` | owner, staff           | PS-17        |
| POST   | `/tool-checkouts/:id/return`     | owner, staff           | PS-16, PS-17 |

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

A Server-Sent Events stream for live screens. Each message is `event: <name>` with a JSON `data:` line, for example `event: schedule.changed` and `data: {"machineId":3}`. A comment line is sent every 25 seconds to keep the connection open. Names in use: `schedule.changed`, `queue.changed`, `payment.recorded`, `farmer.changed`, `outbox.changed`, `request.changed`, `tools.changed`, `maintenance.changed`, `parts.changed`. Payloads carry ids only; the screen refetches what changed.

Events come from PostgreSQL `LISTEN/NOTIFY` on the channel `dharti_events`, so every API process sends them to its own open screens. A service publishes with `publish(db, { name, data })` from `lib/events.ts` after it writes.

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

Body: `{ farmerId, fieldId, serviceId, preferredDate, crop?, estimatedQuantity, slot?: { startsAt, hours } }`.

Creates the booking, prices it from the rate card (the farmer group's own rate first, then the standard rate, for the preferred date) and files it under the season of that date, in one transaction.

- Without `slot` the booking joins the queue: `201 { id, status: "queued", quotedRate, queuePosition }`.
- With `slot` it also books one free machine for each type the service needs (a tractor and a rotavator for tractor work) and a free operator, then becomes `scheduled`: `201 { id, status: "scheduled", quotedRate, blocks: [{ machineId, code, startsAt, endsAt, travelMinutes }], operatorId }`. Each block starts early by the travel time.
- `409 SLOT_NOT_FREE` with the reason ("No free tractor at that time") when the slot cannot be filled. `409 MACHINE_BUSY` or `OPERATOR_BUSY` when someone else took it a moment earlier, and `409 MACHINE_SERVICE_DUE` when the job would run a machine past its service. In every case nothing is saved.
- `400 WRONG_FIELD` when the field belongs to another farmer; `400 NO_RATE` or `NO_SEASON` when the date has no rate or season; `404` for an unknown farmer or service.

### GET /queue

Query: `serviceId` (optional), `q` (part of the farmer's name), `page`, `pageSize` (default 20, at most 100). Returns `{ items, total, page, pageSize, pages }` where each item is `{ bookingId, serviceId, serviceName, position, farmerId, farmerName, villageName, preferredDate, queuedAt, priority, overrideReason }`. Within a service, higher priority first, then the time the farmer first asked.

### POST /bookings/:id/queue-jump

Body: `{ priority: 1..9, reason }`. Moves a queued booking up. The reason is required (at least 5 characters) and, with the staff member's id, is saved on the booking and written to `audit_log` (`action: "queue_jump"`, details with the reason and positions before and after) in the same transaction. Returns `{ bookingId, fromPosition, toPosition, priority }`. `409 NOT_QUEUED` if the booking is no longer waiting, `409 ALREADY_PRIORITISED` if it already has that priority or higher.

### GET /schedule

Query: `date` (`YYYY-MM-DD`, India time). Returns everything the booking board draws for that day: `{ date, machines: [{ id, code, type, status }], machineBlocks: [{ id, machineId, kind, bookingId, farmerName, villageName, startsAt, endsAt, travelMinutes, note }], operatorBlocks: [{ id, operatorId, operatorName, kind, bookingId, startsAt, endsAt, note }] }`. Cancelled blocks are left out.

### POST /bookings/:id/cancel

Body: `{ reason }` (at least 5 characters). Cancels a booking that has not started: the database frees its machine and operator blocks, the reason is saved on the booking and the staff member and reason are written to `audit_log`. Returns `{ bookingId, status: "cancelled" }`. `409 JOB_STARTED` once the job is in progress or has a job card, `409 ALREADY_CANCELLED`. No fee is charged for cancelling (rain or otherwise) until the owner decides a rule.

### POST /bookings/:id/reschedule

Body: `{ slot: { startsAt, hours }, reason? }`. Moves a scheduled booking, or places a queued one, in one transaction. The old blocks are marked cancelled (kept as history) and new ones are booked with the same rules as `POST /bookings`. If the new slot is refused (`409 SLOT_NOT_FREE` and the other booking errors) nothing changes. The farmer gets the booking-confirmed text in the outbox. Returns `{ id, status, blocks, operatorId }`. `409 JOB_STARTED` once the job has begun.

### POST /operators/:id/leave

Body: `{ from, to, note?, reassign? }`. Puts leave on the operator's calendar, so the database refuses any booking over it. If the operator already has jobs in that time the answer is `409 OPERATOR_HAS_JOBS` naming the bookings. With `reassign: true` each job goes to another free operator, and `409 NO_REPLACEMENT_OPERATOR` (nothing saved) if one cannot be found. Returns `201 { leaveId, operatorId, reassigned: [{ bookingId, toOperatorId }] }`.

### POST /machines/:id/breakdown

Body: `{ description, startsAt?, hours? }` (starts now, 24 hours by default, at most 240). Records a breakdown in the workshop log and blocks the machine's calendar. Every booked job in that time moves to a free machine of the same type for the same hours (and the farmer gets the breakdown text in the outbox); a job with no replacement goes back in the queue at its original place and is listed in `backInQueue` with the farmer's name and phone so staff can call. Returns `201 { maintenanceEventId, machine, from, to, moved, backInQueue }`. `409 JOB_IN_PROGRESS` if the machine is in the middle of a job.

Messages are queued in `notification_outbox`; sending them is issue #12. Cancel and reschedule send `schedule.changed` and `queue.changed`, leave and breakdown send the same, on `GET /events`.

Creating a booking sends `schedule.changed` (scheduled) or `queue.changed` (queued), and a queue jump sends `queue.changed`, on `GET /events`.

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

**`POST /requests/straw-reaper-offer`** with `{ bookingId }` follows a finished harvest (PS-22). It starts a `system_followup` request for the straw reaper, linked to the harvest by `parent_booking_id`, and queues the `straw_reaper_offer` message in the farmer's language. It answers `201 { request, created: true }`, or `200` with `created: false` when the harvest already has its follow-up; nothing is sent twice. A booking that is not a combine harvester job gives `409 NOT_A_HARVEST`, a harvest whose job card has no end time `409 HARVEST_NOT_FINISHED`, an unknown booking `404`. The job-cards module calls the same service method when a harvest job finishes.

### Workshop: machines

Every response sends `Cache-Control: no-store`: service hours and breakdowns change the schedule.

**`GET /machines/service-due?dueOnly=&page=&pageSize=`** returns an offset page of engines, the fewest hours left first: `{ machineId, code, machineType, status, engineHours, serviceIntervalHours, hoursSinceService, hoursOverdue, isDue, plannedHours, hoursLeft }`. The numbers come from the `machine_service_due` and `machine_service_budget` views, as decimal strings; `hoursLeft` counts hours already booked. `dueOnly=true` lists only engines at or past their service (CH-01 and CH-02 at 80 hours overdue in the demo data); `dueOnly` accepts only `true` or `false`.

**`POST /machines/:id/breakdowns`** with `{ description, expectedBackAt, mechanicName?, mechanicPhone? }` reports a breakdown (PS-21). In one transaction it:

- records a `breakdown` maintenance event at the machine's meter, with the mechanic as `Name (phone)`;
- sets the machine `under_repair`;
- blocks its calendar until `expectedBackAt`. A job in progress keeps its slot, and the block starts when that job ends;
- puts every `scheduled` booking of this machine in that window back in the queue, cancelling its machine and operator blocks. The booking keeps its `queued_at`, so it keeps its place in the fair queue. Finding it another machine is the booking engine's work.

After the commit it queues `breakdown_alert` for the active owner and staff (English) and the mechanic (Hindi), naming the village of the job the machine was on, or the yard. It also queues `breakdown_wait` for every farmer with a queued booking that needs this kind of machine, in the farmer's language. Each message has a dedupe key with the event id. The answer is `201 { maintenanceEventId, machineId, machineCode, releasedBookingIds, farmersNotified, peopleAlerted }`.

| Error                                             | When                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `400 VALIDATION` on `expectedBackAt`              | In the past, more than 30 days away, or before the job in progress ends |
| `400 VALIDATION` on `mechanicPhone`               | A mechanic name without a phone, or the reverse                         |
| `404`                                             | No such machine                                                         |
| `409 ALREADY_UNDER_REPAIR`, `409 MACHINE_RETIRED` | The machine is already in the workshop, or retired                      |
| `409 MACHINE_BUSY`                                | Another service or breakdown block is already in the window             |

Every report sends `maintenance.changed` and `schedule.changed` with `{ machineId }`.

### Workshop: spare parts

**`GET /spare-parts?reorderOnly=&q=&page=&pageSize=`** returns an offset page, parts to reorder first, then by part number: `{ id, partNo, name, machineType, onHand, reorderLevel, needsReorder, unitCost }`. Stock is the sum of movements (the `spare_part_stock` view). `q` matches the part number or name; `reorderOnly=true` lists only parts at or below their reorder level.

**`POST /spare-parts/:id/purchases`** with `{ quantity, unitCost }` records parts that arrived (a `purchase` movement, by the signed-in user) and returns `201` with the part and its new stock. `quantity` is a whole number from 1 to 1000; `unitCost` has up to 2 decimals. An unknown part gives `404`. Sends `parts.changed` with `{ id }`.

### Operator's day and job cards

Operators only see and change their own jobs; access to another operator's job or card returns `404`. Responses are not cached. **`GET /jobs?date=&operatorId=&page=&pageSize=`** lists jobs for one business day (IST). **`POST /job-cards`** starts a scheduled job; **`POST /job-cards/:id/finish`** records end readings, downtime and covered area. **`POST /job-cards/:id/photo`** accepts a JPEG, PNG or WebP photo up to 5 MB, and **`GET /job-cards/:id/photo`** retrieves it. **`POST /job-cards/:id/confirm`** records farmer confirmation; **`POST /job-cards/:id/dispute`** keeps the farmer's reason and records when it was raised. Confirmation preserves the dispute note as history.

**`POST /field-cash`** records cash an operator collected on site. **`GET /field-cash`** lists cash still with operators; **`POST /field-cash/:id/handover`** marks it received by the signed-in office user. Field cash is not a payment and does not change khata. **`POST /fuel`** records a diesel fill; **`GET /fuel?machineId=&page=&pageSize=`** lists fills for office staff. Operators must attach a fuel record to their own job card and its machine.

### GET /tool-checkouts

Lists checked-out tools by due time. **Auth:** owner, staff.

**Query**

| Param      | Type   | Rules                                                    |
| ---------- | ------ | -------------------------------------------------------- |
| `page`     | number | Default 1                                                |
| `pageSize` | number | Default 20, at most 100                                  |
| `q`        | string | Optional tool code or farmer name, at least 2 characters |
| `status`   | string | `out` by default; `overdue` or `returned`                |

**Response `200`:** `{ items, total, page, pageSize, pages }`. Each item includes the farmer and tool, checkout conditions, return time and settlement fields from `tool_checkout_settlement`.

### POST /tool-checkouts

Checks out an active take-home tool. **Auth:** owner, staff.

**Request:** `{ "toolId": 1, "farmerId": 1, "bookingId": 1, "dueBackAt": "2026-12-22T12:00:00+05:30", "conditionOut": "good" }`. `bookingId` is optional and, when present, must belong to the farmer. `conditionOut` is `good` or `worn`.

The API snapshots the current group rate (then the standard rate) and the rental service deposit. The partial unique index prevents a second open checkout for the same tool.

**Response `201`:** the checkout and current settlement view, including the due time, daily rate, deposit and overdue status.

**Errors:** `400` malformed fields or due time not in the future · `401` not signed in · `403` wrong role · `404` tool/farmer/booking not found · `409` tool already out (`TOOL_OUT`); inactive, damaged, lost or not take-home (`TOOL_UNAVAILABLE`); or no current rate (`RATE_NOT_FOUND`).

### GET /tool-checkouts/:id/settlement

Returns the checkout and database-calculated settlement. **Auth:** owner, staff.

**Response `200`:** includes `lateDays`, `lateFee`, `damageCharge`, `depositAmount`, `refundDue` and `shortfallToKhata`. The view is the source of truth for settlement and overdue calculations.

**Errors:** `400` invalid id · `401` not signed in · `403` wrong role · `404` checkout not found.

### POST /tool-checkouts/:id/return

Checks a tool back in and records its return condition. **Auth:** owner, staff.

**Request:** `{ "conditionIn": "damaged", "damageNote": "Cracked tank", "damageCharge": "400.00" }`. Conditions are `good`, `worn`, `damaged` or `lost`. Explain each damage charge; `damaged` and `lost` returns require a positive charge and a note.

The API locks the checkout, calculates the deposit refund using the database settlement rule, and updates the tool's current condition in one transaction.

**Response `200`:** the updated checkout and settlement.

**Errors:** `400` invalid fields · `401` not signed in · `403` wrong role · `404` checkout not found · `409` already returned.

**Follow-ups:** Posting a settlement shortfall to khata belongs to the billing/payments service. Generating overdue messages belongs to the outbox service; this API exposes overdue checkouts until that service is available.

## Errors from database rules

The error handler (`apps/api/src/lib/db-errors.ts`) maps each constraint name to one message and code. `machine_within_service_hours` returns `409` with code `MACHINE_SERVICE_DUE` and the database's sentence, for example "TR-03 has 1 h left before its service; this job needs 3 h".
