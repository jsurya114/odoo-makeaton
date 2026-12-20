// What picking a machine type does to the engine readings already typed in the Add machine form.
import type { MachineTypeItem } from '@dharti/shared';

/**
 * True only when the newly picked type is an implement (no engine), whose readings must not be saved.
 * Picking an engine type, or going back to "Choose a type", keeps what was typed (PR #97 review).
 */
export function clearsEngineReadings(picked: MachineTypeItem | undefined): boolean {
  return picked !== undefined && !picked.hasEngine;
}
