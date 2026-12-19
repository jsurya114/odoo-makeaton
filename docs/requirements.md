# Requirements

| Field             | Value                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| Version           | 1.0                                                                                                           |
| Owner             | Team lead (Jasil M)                                                                                           |
| Last updated      | 19 December 2026                                                                                              |
| Source            | Official problem statement: Agri Equipment Rental Management System                                           |
| Related documents | [Implementation plan](implementation-plan.md) · [CONTRIBUTING.md §3.6](../CONTRIBUTING.md#36-footer-trailers) |

The official brief is the source of truth. Each requirement has a stable ID and
an acceptance outcome, so commits, reviews and the final demo can be checked
against the same list.

**Status:** `todo`, `doing`, `done`, or `dropped` (with a reason). Owners update
their own status only when the relevant implementation is verified.

The owner labels below refer to the roles in the implementation plan. The
database model is a dependency for schema-dependent implementations; its
existence alone does not mark a requirement done.

## 1. Calls before the monsoon

| ID   | Requirement                                                         | Acceptance outcome                                                                                  | Owner | Status |
| ---- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----- | ------ |
| PS-1 | Capture requests from calls, missed calls and WhatsApp voice notes  | A staff member can see and handle every recorded request without losing its original time or source | B     | doing  |
| PS-2 | Maintain farmer, village, field, crop and requested service details | A returning farmer can be found and their saved fields selected without entering them again         | B     | doing  |
| PS-3 | Handle requests made by a sarpanch for a farmer group               | Staff can associate multiple families' bookings with the group and trace each family's request      | B     | todo   |
| PS-4 | Accept bigha or acres with district-specific conversion             | A field is stored once in acres while preserving the entered quantity and unit                      | B     | doing  |
| PS-5 | Confirm bookings in simple Hindi                                    | The system generates a Hindi confirmation with the booking details and records it for delivery      | B     | todo   |

## 2. After the 100 mm rain

| ID    | Requirement                                                               | Acceptance outcome                                                                                   | Owner | Status |
| ----- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----- | ------ |
| PS-6  | Show machine and operator availability, including travel between villages | Staff can select a feasible slot and the system refuses overlapping machine commitments              | A, D  | todo   |
| PS-7  | Manage operator schedules and leave                                       | An unavailable operator cannot be assigned to an overlapping job                                     | A, D  | todo   |
| PS-8  | Maintain a visible, fair booking queue                                    | Requests are served in order; any priority override records its reason and responsible staff member  | A, D  | todo   |
| PS-9  | Apply agreed farmer-group rates                                           | A booking uses its applicable rate and retains that rate for later billing                           | C     | todo   |
| PS-10 | Reschedule and cancel when weather changes plans                          | Staff can update a booking and its related commitments without leaving conflicting or orphaned slots | A     | todo   |

## 3. Stuck in the black soil

| ID    | Requirement                                      | Acceptance outcome                                                                          | Owner | Status |
| ----- | ------------------------------------------------ | ------------------------------------------------------------------------------------------- | ----- | ------ |
| PS-11 | Record work from an operator's phone             | The assigned operator can enter start and end meter readings against their job              | B     | doing  |
| PS-12 | Record actual area and finished-field evidence   | The job card includes area and a finished-field photo, with an explicit farmer confirmation | B     | doing  |
| PS-13 | Bill from the recorded work                      | The billed hours or acres match the confirmed job and agreed rate                           | C     | todo   |
| PS-14 | Exclude explained stuck time from hourly charges | A 4.5-hour meter difference with one hour stuck produces 3.5 billable hours                 | B, C  | doing  |
| PS-15 | Track diesel fills for machines and jobs         | Each fill records the machine, job, quantity and cost, and is available for reporting       | B, A  | doing  |

## 4. Whitefly in August

| ID    | Requirement                                                  | Acceptance outcome                                                                                    | Owner | Status |
| ----- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ----- | ------ |
| PS-16 | Check tools out and back in, recording condition both times  | Staff know the current holder and cannot issue the same tool to another farmer while it is out        | C     | doing  |
| PS-17 | Calculate late charges and settle the deposit against damage | Late days and damage appear separately, with the remaining refund or amount owed calculated correctly | C     | doing  |
| PS-18 | Identify overdue tools and contact farmers                   | Staff can find tools past their due time and generate a reminder for the holder                       | C     | doing  |

## 5. The wheat harvest in March

| ID    | Requirement                                                | Acceptance outcome                                                                           | Owner | Status |
| ----- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----- | ------ |
| PS-19 | Service machines by engine hours                           | Staff see machines due or overdue and cannot schedule work beyond the allowed service budget | A, D  | doing   |
| PS-20 | Track spare parts and seasonal stock                       | Staff can find current stock, parts used and low-stock items before the season               | D     | doing   |
| PS-21 | Report breakdowns and alert affected people                | A breakdown alerts staff or the owner and identifies waiting farmers who must be notified    | A, D  | todo   |
| PS-22 | Follow every completed harvest with a straw reaper booking | Completing a harvest creates a traceable follow-up request for the farmer                    | D, B  | doing   |

## 6. The owner after the wheat is sold

| ID    | Requirement                                            | Acceptance outcome                                                                                 | Owner | Status |
| ----- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ----- | ------ |
| PS-23 | Give each farmer a clear, itemized bill and khata      | Bills show each job, hour or acre, charges and outstanding balance                                 | C     | doing  |
| PS-24 | Record cash and UPI payments and remind unpaid farmers | Payments reduce the correct outstanding balance; unpaid amounts can trigger reminders              | C     | doing  |
| PS-25 | Keep agricultural machine hire free of GST             | The bill clearly records that no GST is charged for machine hire                                   | C     | doing  |
| PS-26 | Pay operators for recorded hours                       | Staff can calculate each operator's eligible hours and record the payout                           | C, D  | todo   |
| PS-27 | Track tractor loan EMIs                                | The owner can see amounts due and payments made against machine loans                              | C     | todo   |
| PS-28 | Track a 40% harvester subsidy claim                    | The owner's claim tracker shows the amount, status and received payment if applicable              | C     | todo   |
| PS-29 | Report performance today, this week and this season    | The owner can compare income, running cost, utilisation and idle machines, and see dues by village | A, D  | todo   |
| PS-30 | Share the owner's performance numbers                  | The owner can produce a read-only report for another person when needed                            | A, D  | todo   |

## Verification

- Implement the smallest working end-to-end version of every explicit
  requirement before expanding optional functionality.
- Mark a requirement done only when the responsible owner has verified its
  acceptance outcome. Schema and UI work alone do not establish completion.
- Link the relevant `PS-n` in commits and pull requests; include the
  acceptance outcome in the review and demo.
