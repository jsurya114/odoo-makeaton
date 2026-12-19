// Sends a live event after a write has been saved, without letting a failed send undo the good news.

import { logger } from './logger.ts';
import type { LiveEvent } from './sse.ts';

/** Sends a live event so open screens refresh. */
export type Notifier = (event: LiveEvent) => Promise<void>;

/**
 * The record is already committed here. Returning an error would make the user try again and save it twice,
 * so a failed announcement is logged instead.
 */
export async function announce(notify: Notifier, event: LiveEvent): Promise<void> {
  try {
    await notify(event);
  } catch (error) {
    logger.warn('Could not announce a saved change', { event: event.name, error: String(error) });
  }
}
