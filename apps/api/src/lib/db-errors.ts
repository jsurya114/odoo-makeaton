// Turns a PostgreSQL rule violation into a friendly HttpError. One table per constraint name.
// Add a row here whenever a migration adds a rule (docs/engineering-standards.md section 6).

import { HttpError } from './http-error.ts';

interface PgError {
  code?: string;
  constraint?: string;
  message?: string;
  column?: string;
}

interface Mapped {
  message: string;
  code: string;
  field?: string;
}

const MESSAGES: Record<string, Mapped> = {
  machine_no_double_booking: { message: 'That machine is already booked at that time', code: 'MACHINE_BUSY' },
  operator_no_double_booking: {
    message: 'That operator is already booked or on leave at that time',
    code: 'OPERATOR_BUSY',
  },
  rate_card_no_overlap: { message: 'Another rate already covers these dates', code: 'RATE_OVERLAP' },
  tool_checkout_one_open_per_tool: { message: 'That tool is already checked out', code: 'TOOL_OUT' },
  override_is_explained: {
    message: 'Give a reason for moving this farmer up the queue',
    code: 'QUEUE_REASON',
    field: 'queueOverrideReason',
  },
  confirm_needs_evidence: {
    message: 'The job needs end readings and a finished-field photo before the farmer confirms',
    code: 'EVIDENCE_MISSING',
  },
  downtime_within_meter: {
    message: 'Stuck time cannot be longer than the meter hours',
    code: 'DOWNTIME_TOO_LONG',
    field: 'downtimeMinutes',
  },
  downtime_is_explained: {
    message: 'Say why the machine was stuck',
    code: 'DOWNTIME_REASON',
    field: 'downtimeReason',
  },
  cancel_is_explained: {
    message: 'Give a reason for cancelling',
    code: 'CANCEL_REASON',
    field: 'cancelReason',
  },
  job_card_booking_id_key: {
    message: 'This job already has a job card',
    code: 'JOB_STARTED',
    field: 'bookingId',
  },
  job_card_check: {
    message: 'The end time must be after the start time',
    code: 'BAD_END_TIME',
    field: 'endedAt',
  },
  job_card_check1: {
    message: 'The end reading cannot be lower than the start reading',
    code: 'METER_ORDER',
    field: 'hourMeterEnd',
  },
  job_card_area_covered_acres_check: {
    message: 'The area must be more than 0',
    code: 'BAD_AREA',
    field: 'areaCoveredAcres',
  },
  job_card_operator_fkey: {
    message: 'Only an operator can have a job card',
    code: 'NOT_AN_OPERATOR',
    field: 'operatorId',
  },
  farmer_phone_check: {
    message: 'Enter a valid 10-digit Indian mobile number',
    code: 'BAD_PHONE',
    field: 'phone',
  },
  booking_field_of_farmer_fkey: {
    message: 'That field does not belong to this farmer',
    code: 'WRONG_FIELD',
    field: 'fieldId',
  },
  operator_schedule_operator_fkey: {
    message: 'Only an operator can be put on the operator calendar',
    code: 'NOT_AN_OPERATOR',
    field: 'operatorId',
  },
  machine_within_service_hours: {
    message: 'That machine does not have enough hours left before its service',
    code: 'MACHINE_SERVICE_DUE',
  },
  meter_within_elapsed_time: {
    message:
      'That end reading is too many hours for this job. Check the reading, or ask the office to correct the job card',
    code: 'METER_IMPLAUSIBLE',
    field: 'hourMeterEnd',
  },
  meter_start_matches_machine: {
    message:
      'That start reading does not match the machine meter. Check the reading, or ask the office to correct the machine',
    code: 'METER_START',
    field: 'hourMeterStart',
  },
  travel_fits_in_block: {
    message: 'Travel time must be shorter than the booked slot',
    code: 'TRAVEL_TOO_LONG',
    field: 'travelMinutes',
  },
  service_reading_matches_meter: {
    message: 'The service reading must be between the last service and the machine meter',
    code: 'SERVICE_READING',
  },
  service_needs_calendar_block: {
    message: 'A scheduled service needs a service block on the machine calendar',
    code: 'SERVICE_NEEDS_BLOCK',
  },
  machine_code_key: {
    message: 'A machine with this code already exists',
    code: 'MACHINE_CODE_TAKEN',
    field: 'code',
  },
  machine_interval_needs_engine: {
    message: 'Only a machine with an engine has a service interval',
    code: 'NO_ENGINE',
    field: 'serviceIntervalHours',
  },
  app_user_phone_key: {
    message: 'This phone number already has an account. Sign in instead',
    code: 'PHONE_TAKEN',
    field: 'phone',
  },
  partner_village_id_fkey: {
    message: 'Choose a village from the list',
    code: 'BAD_VILLAGE',
    field: 'villageId',
  },
  partner_equipment_machine_type_id_fkey: {
    message: 'Choose a machine type from the list',
    code: 'BAD_MACHINE_TYPE',
    field: 'machineTypeId',
  },
  equipment_meter_needs_engine: {
    message: 'Only a machine with an engine has a meter and a service',
    code: 'NO_ENGINE',
    field: 'engineHours',
  },
  equipment_review_is_final: {
    message: 'This listing has already been reviewed',
    code: 'ALREADY_REVIEWED',
  },
  service_within_meter: {
    message: 'The last service cannot be past the meter reading',
    code: 'SERVICE_READING',
    field: 'lastServiceEngineHours',
  },
  service_not_in_future: {
    message: 'The last service cannot be in the future',
    code: 'SERVICE_DATE',
    field: 'lastServiceOn',
  },
  payout_has_reference: {
    message: 'Enter the UPI or bank reference',
    code: 'PAYOUT_REFERENCE',
    field: 'reference',
  },
  invoice_check: {
    message: 'The invoice due date cannot be before it was issued',
    code: 'BAD_DUE_DATE',
    field: 'dueOn',
  },
  upi_has_reference: { message: 'Enter the UPI reference', code: 'UPI_REFERENCE', field: 'reference' },
  payment_upi_reference_key: {
    message: 'This UPI reference has already been used',
    code: 'REFERENCE_USED',
    field: 'reference',
  },
  payment_claim_reference_key: {
    message: 'This UPI reference has already been used',
    code: 'REFERENCE_USED',
    field: 'reference',
  },
  payment_farmer_id_fkey: {
    message: 'Choose a farmer from the list',
    code: 'UNKNOWN_FARMER',
    field: 'farmerId',
  },
  farmer_phone_key: {
    message: 'A farmer with this phone number already exists',
    code: 'PHONE_TAKEN',
    field: 'phone',
  },
  farmer_village_id_fkey: {
    message: 'Choose a village from the list',
    code: 'BAD_VILLAGE',
    field: 'villageId',
  },
  farmer_farmer_group_id_fkey: {
    message: 'Choose a group from the list',
    code: 'BAD_GROUP',
    field: 'farmerGroupId',
  },
  field_village_id_fkey: {
    message: 'Choose a village from the list',
    code: 'BAD_VILLAGE',
    field: 'villageId',
  },
  field_farmer_id_label_key: {
    message: 'This farmer already has a field with that name',
    code: 'FIELD_NAME_TAKEN',
    field: 'label',
  },
  field_area_acres_check: {
    message: 'A field can be at most 500 acres',
    code: 'BAD_AREA',
    field: 'enteredArea',
  },
};

const FALLBACK: Record<string, { status: number; message: string; code: string }> = {
  '23P01': { status: 409, message: 'That time is already taken', code: 'CONFLICT' },
  '23505': { status: 409, message: 'That already exists', code: 'DUPLICATE' },
  '23503': { status: 400, message: 'A linked record is missing or not allowed', code: 'BAD_REFERENCE' },
  '23514': { status: 400, message: 'That value is not allowed', code: 'CHECK_FAILED' },
};

const STATUS: Record<string, number> = { '23P01': 409, '23505': 409, '23503': 400, '23514': 400 };

/** Returns an HttpError for a known rule violation, or null when the error is something else. */
export function mapDatabaseError(error: unknown): HttpError | null {
  const pgError = error as PgError;
  const sqlstate = pgError?.code;
  if (!sqlstate || !(sqlstate in STATUS)) return null;

  const known = pgError.constraint ? MESSAGES[pgError.constraint] : undefined;
  if (known) {
    // A rule raised by a trigger carries the database's own sentence, which names the machine and the hours.
    const message =
      sqlstate === '23514' && pgError.constraint === 'machine_within_service_hours' && pgError.message
        ? pgError.message
        : known.message;
    return new HttpError(
      sqlstate === '23514' && pgError.constraint === 'machine_within_service_hours' ? 409 : STATUS[sqlstate]!,
      message,
      known.field ? { [known.field]: message } : undefined,
      known.code,
    );
  }
  const fallback = FALLBACK[sqlstate]!;
  return new HttpError(fallback.status, fallback.message, undefined, fallback.code);
}
