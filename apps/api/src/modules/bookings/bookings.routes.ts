// Booking routes: availability, create a booking, the fair queue, queue jumps and the day's schedule.
// HTTP only; the rules live in the services. Office staff and the owner use these routes.

import { Router, type RequestHandler } from 'express';
import { sql, type Kysely } from 'kysely';
import {
  availabilityQuerySchema,
  bookingCreateSchema,
  idParamsSchema,
  queueJumpSchema,
  queueQuerySchema,
  scheduleQuerySchema,
  type AvailabilityQuery,
  type BookingCreateInput,
  type QueueJumpInput,
  type QueueQuery,
} from '@dharti/shared';
import { publish } from '../../lib/events.ts';
import type { Database } from '../../lib/db.ts';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import { findAvailability } from './availability.service.ts';
import { createBooking } from './bookings.service.ts';
import { jumpQueue, listQueue } from './queue.service.ts';
import { getDaySchedule } from './schedule.service.ts';

export function bookingsRouter(db: Kysely<Database>, auth: RequestHandler): Router {
  const router = Router();
  const office = [auth, requireRole('owner', 'staff')];

  router.get('/availability', ...office, validate(availabilityQuerySchema, 'query'), async (req, res) => {
    const q = req.validated?.query as AvailabilityQuery;
    res.json(
      await findAvailability(db, {
        serviceId: q.serviceId,
        villageId: q.villageId,
        startsAt: new Date(q.startsAt),
        hours: q.hours,
      }),
    );
  });

  // The rental services a booking can be made for, for the booking form's choice list.
  router.get('/services', ...office, async (_req, res) => {
    const rows = (
      await sql<{
        id: string;
        code: string;
        name: string;
        name_hi: string;
        billing_unit: string;
        needs_operator: boolean;
      }>`SELECT id, code, name, name_hi, billing_unit, needs_operator FROM rental_service ORDER BY id`.execute(
        db,
      )
    ).rows;
    res.json({
      items: rows.map((r) => ({
        id: Number(r.id),
        code: r.code,
        name: r.name,
        nameHi: r.name_hi,
        billingUnit: r.billing_unit,
        needsOperator: r.needs_operator,
      })),
    });
  });

  router.get('/schedule', ...office, validate(scheduleQuerySchema, 'query'), async (req, res) => {
    res.json(await getDaySchedule(db, (req.validated?.query as { date: string }).date));
  });

  router.get('/queue', ...office, validate(queueQuerySchema, 'query'), async (req, res) => {
    res.json(await listQueue(db, req.validated?.query as QueueQuery));
  });

  router.post('/bookings', ...office, validate(bookingCreateSchema), async (req, res) => {
    const booking = await createBooking(db, req.validated?.body as BookingCreateInput, { id: req.user!.id });
    await publish(db, {
      name: booking.status === 'scheduled' ? 'schedule.changed' : 'queue.changed',
      data: { bookingId: booking.id },
    });
    res.status(201).json(booking);
  });

  router.post(
    '/bookings/:id/queue-jump',
    ...office,
    validate(idParamsSchema, 'params'),
    validate(queueJumpSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const moved = await jumpQueue(db, id, req.validated?.body as QueueJumpInput, { id: req.user!.id });
      await publish(db, { name: 'queue.changed', data: { bookingId: id } });
      res.json(moved);
    },
  );

  return router;
}
