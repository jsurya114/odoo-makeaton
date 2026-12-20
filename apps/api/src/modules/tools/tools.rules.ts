// PS-16: a tool that came back broken, or never came back, cannot go to another farmer.

import type { ToolCondition } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';

export const UNUSABLE_CONDITIONS: readonly ToolCondition[] = ['damaged', 'lost'];

/** Refuses a checkout when the tool's last recorded condition is damaged or lost. */
export function assertToolUsable(condition: ToolCondition): void {
  if (!UNUSABLE_CONDITIONS.includes(condition)) return;
  throw new HttpError(
    409,
    `This tool is ${condition} and cannot be checked out`,
    undefined,
    'TOOL_UNAVAILABLE',
  );
}
