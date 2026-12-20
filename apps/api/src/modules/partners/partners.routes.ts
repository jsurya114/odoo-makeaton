// Partner routes. HTTP only: the rules live in partners.service.ts.
//   POST /api/auth/register                 anyone: a partner signs up and is signed in
//   /api/partner/...                        the signed-in partner's own equipment and wallet
//   /api/partner-equipment, /api/partners   owner and staff: review listings and record payouts

import { Router, type RequestHandler } from 'express';
import {
  equipmentApproveSchema,
  equipmentCreateSchema,
  equipmentListQuerySchema,
  equipmentRejectSchema,
  idParamSchema,
  partnerListQuerySchema,
  partnerSignupSchema,
  payoutCreateSchema,
  walletListQuerySchema,
  type EquipmentApproveInput,
  type EquipmentCreateInput,
  type EquipmentListQuery,
  type EquipmentRejectInput,
  type IdParam,
  type MachineTypeItem,
  type PartnerListQuery,
  type PartnerSignupInput,
  type PayoutCreateInput,
  type WalletListQuery,
} from '@dharti/shared';
import type { RateLimiter } from '../../lib/rate-limit.ts';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import { startSession, tooManyTries } from '../auth/auth.routes.ts';
import type { SessionStore } from '../auth/sessions.queries.ts';
import type { PartnersService } from './partners.service.ts';

export interface PartnersRouterOptions {
  service: PartnersService;
  listMachineTypes(): Promise<MachineTypeItem[]>;
  authenticate: RequestHandler;
  secret: string;
  secureCookie: boolean;
  sessions: SessionStore;
  /** Limits sign-ups per address, so one address cannot fill the database with accounts. */
  signupLimiter: RateLimiter;
}

export function partnersRouter(options: PartnersRouterOptions): Router {
  const { service, listMachineTypes, authenticate, secret, secureCookie, sessions, signupLimiter } = options;
  const router = Router();
  // requireRole runs after authenticate, so req.user is always set in the handlers below.
  const me = (req: { user?: { id: number } }) => req.user!.id;

  router.post('/auth/register', validate(partnerSignupSchema), async (req, res) => {
    const wait = signupLimiter.attempt(req.ip ?? '');
    if (wait > 0) tooManyTries(res, wait);
    const user = await service.signUp(req.validated?.body as PartnerSignupInput);
    await startSession(res, { sessions, secret, secureCookie }, user.id);
    res.status(201).json(user);
  });

  // Earnings and listings are personal data and change as jobs are billed: never cached.
  router.use('/partner', authenticate, requireRole('partner'), noStore);

  router.get('/partner/machine-types', async (_req, res) => {
    res.json(await listMachineTypes());
  });

  router.get('/partner/equipment', validate(equipmentListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listMyEquipment(me(req), req.validated?.query as EquipmentListQuery));
  });

  router.post('/partner/equipment', validate(equipmentCreateSchema), async (req, res) => {
    res.status(201).json(await service.addEquipment(me(req), req.validated?.body as EquipmentCreateInput));
  });

  router.get('/partner/wallet', async (req, res) => {
    res.json(await service.myWallet(me(req)));
  });

  router.get('/partner/wallet/lines', validate(walletListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.myWalletLines(me(req), req.validated?.query as WalletListQuery));
  });

  router.get('/partner/payouts', validate(walletListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.myPayouts(me(req), req.validated?.query as WalletListQuery));
  });

  router.use(['/partner-equipment', '/partners'], authenticate, requireRole('owner', 'staff'), noStore);

  router.get('/partner-equipment', validate(equipmentListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listEquipment(req.validated?.query as EquipmentListQuery));
  });

  router.post(
    '/partner-equipment/:id/approve',
    validate(idParamSchema, 'params'),
    validate(equipmentApproveSchema),
    async (req, res) => {
      const { sharePercent } = req.validated?.body as EquipmentApproveInput;
      res.json(await service.approve((req.validated?.params as IdParam).id, me(req), sharePercent));
    },
  );

  router.post(
    '/partner-equipment/:id/reject',
    validate(idParamSchema, 'params'),
    validate(equipmentRejectSchema),
    async (req, res) => {
      const { reason } = req.validated?.body as EquipmentRejectInput;
      res.json(await service.reject((req.validated?.params as IdParam).id, me(req), reason));
    },
  );

  router.get('/partners', validate(partnerListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listPartners(req.validated?.query as PartnerListQuery));
  });

  router.post(
    '/partners/:id/payouts',
    validate(idParamSchema, 'params'),
    validate(payoutCreateSchema),
    async (req, res) => {
      const partnerId = (req.validated?.params as IdParam).id;
      res
        .status(201)
        .json(await service.recordPayout(partnerId, req.validated?.body as PayoutCreateInput, me(req)));
    },
  );

  return router;
}
