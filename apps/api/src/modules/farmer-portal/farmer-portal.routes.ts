// Farmer portal routes. HTTP only: the rules live in farmer-portal.service.ts.
//   POST /api/auth/farmer-signup     anyone: a new farmer signs up and is signed in
//   /api/my/...                      the signed-in farmer's own khata, fields and bookings
//   /api/farmers/:id/access          owner and staff: give a known farmer a login or a new PIN

import { Router, type RequestHandler } from 'express';
import {
  farmerAccessSchema,
  farmerSignupSchema,
  fieldCreateSchema,
  idParamSchema,
  portalBookingSchema,
  portalListQuerySchema,
  type FarmerAccessInput,
  type FarmerSignupInput,
  type FieldCreateInput,
  type IdParam,
  type PortalBookingInput,
  type PortalListQuery,
} from '@dharti/shared';
import type { RateLimiter } from '../../lib/rate-limit.ts';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import { startSession, tooManyTries } from '../auth/auth.routes.ts';
import type { FarmerPortalService } from './farmer-portal.service.ts';

export interface FarmerPortalRouterOptions {
  service: FarmerPortalService;
  authenticate: RequestHandler;
  secret: string;
  secureCookie: boolean;
  /** Limits sign-ups per address, so one address cannot fill the database with accounts. */
  signupLimiter: RateLimiter;
}

export function farmerPortalRouter(options: FarmerPortalRouterOptions): Router {
  const { service, authenticate, secret, secureCookie, signupLimiter } = options;
  const router = Router();

  router.post('/auth/farmer-signup', validate(farmerSignupSchema), async (req, res) => {
    const wait = signupLimiter.attempt(req.ip ?? '');
    if (wait > 0) tooManyTries(res, wait);
    const user = await service.signUp(req.validated?.body as FarmerSignupInput);
    startSession(res, user.id, secret, secureCookie);
    res.status(201).json(user);
  });

  // A khata is personal and changes with every bill, so nothing here is kept by a browser or a proxy.
  router.use('/my', authenticate, requireRole('farmer'), noStore);

  router.get('/my', async (req, res) => {
    res.json(await service.profile(req.user!.id));
  });

  router.get('/my/fields', validate(portalListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listFields(req.user!.id, req.validated?.query as PortalListQuery));
  });

  router.post('/my/fields', validate(fieldCreateSchema), async (req, res) => {
    res.status(201).json(await service.addField(req.user!.id, req.validated?.body as FieldCreateInput));
  });

  router.get('/my/bookings', validate(portalListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listBookings(req.user!.id, req.validated?.query as PortalListQuery));
  });

  router.post('/my/bookings', validate(portalBookingSchema), async (req, res) => {
    res.status(201).json(await service.book(req.user!.id, req.validated?.body as PortalBookingInput));
  });

  router.get('/my/bookings/:id', validate(idParamSchema, 'params'), async (req, res) => {
    res.json(await service.getBooking(req.user!.id, (req.validated?.params as IdParam).id));
  });

  const office = [authenticate, requireRole('owner', 'staff'), noStore];

  router.get('/farmers/:id/access', ...office, validate(idParamSchema, 'params'), async (req, res) => {
    res.json(await service.access((req.validated?.params as IdParam).id));
  });

  router.post(
    '/farmers/:id/access',
    ...office,
    validate(idParamSchema, 'params'),
    validate(farmerAccessSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      const { pin } = req.validated?.body as FarmerAccessInput;
      res.json(await service.giveAccess(id, pin, req.user!.id));
    },
  );

  return router;
}
