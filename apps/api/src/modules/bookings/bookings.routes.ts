// Booking routes: availability, create a booking, the fair queue, queue jumps and the day's schedule.
// HTTP only; the rules live in the services. Office staff and the owner use these routes.

import { Router, type RequestHandler } from 'express';
import { sql, type Kysely } from 'kysely';
import {
  availabilityQuerySchema,
  bookingCreateSchema,
  bookingUpdateSchema,
  breakdownSchema,
  cancelSchema,
  idParamsSchema,
  leaveSchema,
  listQuerySchema,
  queueJumpSchema,
  queueQuerySchema,
  rescheduleSchema,
  scheduleQuerySchema,
  type AvailabilityQuery,
  type BookingCreateInput,
  type BookingUpdateInput,
  type BreakdownInput,
  type CancelInput,
  type LeaveInput,
  type ListQuery,
  type QueueJumpInput,
  type QueueQuery,
  type RescheduleInput,
} from '@dharti/shared';
import { publish } from '../../lib/events.ts';
import type { Database } from '../../lib/db.ts';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import { findAvailability } from './availability.service.ts';
import { reportBreakdown } from './breakdown.service.ts';
import { createBooking } from './bookings.service.ts';
import { cancelBooking, rescheduleBooking, updateBooking } from './changes.service.ts';
import { addLeave, listOperators } from './leave.service.ts';
import { listSlotOffers } from './offers.service.ts';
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
  // A farmer chooses from the same list in the portal.
  router.get('/services', auth, requireRole('owner', 'staff', 'farmer'), async (_req, res) => {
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

  // Freed slots with the waiting farmers who fit them, in queue order. Staff pick; nothing is booked here.
  router.get('/queue/offers', ...office, async (_req, res) => {
    res.json({ items: await listSlotOffers(db) });
  });

  router.post('/bookings', ...office, validate(bookingCreateSchema), async (req, res) => {
    const input = req.validated?.body as BookingCreateInput;
    const booking = await createBooking(db, input, { id: req.user!.id });
    await publish(db, {
      name: booking.status === 'scheduled' ? 'schedule.changed' : 'queue.changed',
      data: { bookingId: booking.id },
    });
    if (booking.status === 'scheduled') await publish(db, { name: 'outbox.changed', data: {} });
    if (input.requestId) await publish(db, { name: 'request.changed', data: { id: input.requestId } });
    res.status(201).json(booking);
  });

  router.patch(
    '/bookings/:id',
    ...office,
    validate(idParamsSchema, 'params'),
    validate(bookingUpdateSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const result = await updateBooking(db, id, req.validated?.body as BookingUpdateInput, {
        id: req.user!.id,
      });
      await publish(db, { name: 'queue.changed', data: { bookingId: id } });
      res.json(result);
    },
  );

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

  router.post(
    '/bookings/:id/cancel',
    ...office,
    validate(idParamsSchema, 'params'),
    validate(cancelSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const result = await cancelBooking(db, id, req.validated?.body as CancelInput, { id: req.user!.id });
      await publish(db, { name: 'schedule.changed', data: { bookingId: id } });
      await publish(db, { name: 'queue.changed', data: { bookingId: id } });
      res.json(result);
    },
  );

  router.post(
    '/bookings/:id/reschedule',
    ...office,
    validate(idParamsSchema, 'params'),
    validate(rescheduleSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const result = await rescheduleBooking(db, id, req.validated?.body as RescheduleInput, {
        id: req.user!.id,
      });
      await publish(db, { name: 'schedule.changed', data: { bookingId: id } });
      await publish(db, { name: 'queue.changed', data: { bookingId: id } });
      await publish(db, { name: 'outbox.changed', data: {} });
      res.json(result);
    },
  );

  router.get('/operators', ...office, validate(listQuerySchema, 'query'), async (req, res) => {
    res.json(await listOperators(db, req.validated?.query as ListQuery));
  });

  router.post(
    '/operators/:id/leave',
    ...office,
    validate(idParamsSchema, 'params'),
    validate(leaveSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const result = await addLeave(db, id, req.validated?.body as LeaveInput, { id: req.user!.id });
      await publish(db, { name: 'schedule.changed', data: { operatorId: id } });
      res.status(201).json(result);
    },
  );

  router.post(
    '/machines/:id/breakdown',
    ...office,
    validate(idParamsSchema, 'params'),
    validate(breakdownSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const result = await reportBreakdown(db, id, req.validated?.body as BreakdownInput, {
        id: req.user!.id,
      });
      await publish(db, { name: 'schedule.changed', data: { machineId: id } });
      await publish(db, { name: 'queue.changed', data: { machineId: id } });
      await publish(db, { name: 'outbox.changed', data: {} });
      res.status(201).json(result);
    },
  );

  return router;
}
