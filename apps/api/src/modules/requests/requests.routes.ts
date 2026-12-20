// /api/requests: the inbox, logging a missed call or another contact, and calling a caller back.
// HTTP only: the rules live in requests.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  callBackSchema,
  idParamSchema,
  missedCallSchema,
  requestCreateSchema,
  requestListQuerySchema,
  strawReaperOfferSchema,
  type CallBackInput,
  type IdParam,
  type MissedCallInput,
  type RequestCreateInput,
  type RequestListQuery,
  type StrawReaperOfferInput,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { RequestsService } from './requests.service.ts';

// Requests hold phone numbers, so nothing is kept by a browser or a proxy (standards section 8).
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function requestsRouter(service: RequestsService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use('/requests', authenticate, requireRole('owner', 'staff'), noStore);

  router.get('/requests', validate(requestListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as RequestListQuery));
  });

  // 201 when a new request started, 200 when the caller already had an open one and this joined it.
  router.post('/requests/missed-call', validate(missedCallSchema), async (req, res) => {
    const logged = await service.logMissedCall(req.validated?.body as MissedCallInput);
    res.status(logged.merged ? 200 : 201).json(logged);
  });

  router.post('/requests', validate(requestCreateSchema), async (req, res) => {
    const logged = await service.log(req.validated?.body as RequestCreateInput);
    res.status(logged.merged ? 200 : 201).json(logged);
  });

  router.post('/requests/straw-reaper-offer', validate(strawReaperOfferSchema), async (req, res) => {
    const { bookingId } = req.validated?.body as StrawReaperOfferInput;
    const offer = await service.offerStrawReaper(bookingId);
    res.status(offer.created ? 201 : 200).json(offer);
  });

  router.post(
    '/requests/:id/call-back',
    validate(idParamSchema, 'params'),
    validate(callBackSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      // requireRole has already refused anyone who is not signed in, so a user is always here.
      res.json(await service.callBack(id, req.user!.id, req.validated?.body as CallBackInput));
    },
  );

  return router;
}
