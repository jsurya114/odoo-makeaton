// Enum values shared by the API and the web app. Each list mirrors a
// current PostgreSQL enum in db/migrations/ exactly.

export const USER_ROLES = ['owner', 'staff', 'operator', 'partner', 'farmer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const AREA_UNITS = ['acre', 'bigha'] as const;
export type AreaUnit = (typeof AREA_UNITS)[number];

export const LANGUAGE_CODES = ['hi', 'en'] as const;
export type LanguageCode = (typeof LANGUAGE_CODES)[number];

export const TOOL_CONDITIONS = ['good', 'worn', 'damaged', 'lost'] as const;
export type ToolCondition = (typeof TOOL_CONDITIONS)[number];
/** What staff check on a tool when it goes out and when it comes back (migration 0014). */
export const TOOL_CHECK_ITEMS = ['body', 'blade_nozzle', 'tank_hose', 'accessories', 'clean'] as const;
export type ToolCheckItem = (typeof TOOL_CHECK_ITEMS)[number];
export const OUTBOX_STATUSES = ['queued', 'sent', 'failed'] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];
export const REQUEST_CHANNELS = [
  'call',
  'missed_call',
  'whatsapp_voice',
  'walk_in',
  'group',
  'system_followup',
] as const;
export type RequestChannel = (typeof REQUEST_CHANNELS)[number];

export const REQUEST_STATUSES = ['new', 'called_back', 'booked', 'declined'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const MACHINE_STATUSES = ['available', 'under_repair', 'retired'] as const;
export type MachineStatus = (typeof MACHINE_STATUSES)[number];

export const PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// A staff or operator sign-up waits for the owner, who approves or rejects it.
export const SIGNUP_ROLES = ['staff', 'operator'] as const;
export type SignupRole = (typeof SIGNUP_ROLES)[number];
export const SIGNUP_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type SignupStatus = (typeof SIGNUP_STATUSES)[number];

export const EQUIPMENT_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];
export const EQUIPMENT_CONDITIONS = ['new', 'good', 'fair', 'needs_repair'] as const;
export type EquipmentCondition = (typeof EQUIPMENT_CONDITIONS)[number];
