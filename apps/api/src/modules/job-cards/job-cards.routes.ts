// /api/jobs and /api/job-cards: the operator's day and one job card from start to the farmer's confirmation.
// HTTP only: the rules live in job-cards.service.ts.

import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import {
  idParamSchema,
  jobCardDisputeSchema,
  jobCardFinishSchema,
  jobCardStartSchema,
  jobListQuerySchema,
  photoListQuerySchema,
  photoParamsSchema,
  type IdParam,
  type PhotoListQuery,
  type PhotoParams,
  type JobCardDisputeInput,
  type JobCardFinishInput,
  type JobCardStartInput,
  type JobListQuery,
} from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import { MAX_PHOTO_BYTES } from '../../lib/uploads.ts';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { JobCardsService } from './job-cards.service.ts';

// Job cards hold farmers' names and phone numbers, so nothing is kept by a browser or a proxy (standards section 8).
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0, parts: 2 },
});

/** Reads one file in the "photo" part, and turns an upload problem into the same error format as any other. */
const receivePhoto: RequestHandler = (req, res, next) => {
  upload.single('photo')(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return next(
        new HttpError(
          413,
          'The photo is too large. Send one under 5 MB',
          { photo: 'The photo is too large (5 MB at most)' },
          'TOO_LARGE',
        ),
      );
    }
    const message = 'Send one photo in the "photo" field';
    next(new HttpError(400, message, { photo: message }, 'BAD_PHOTO'));
  });
};

export function jobCardsRouter(service: JobCardsService, authenticate: RequestHandler): Router {
  const router = Router();
  const anyone = requireRole('owner', 'staff', 'operator');
  // A farmer opens the card of work done for them, with its photos.
  const cardReaders = requireRole('owner', 'staff', 'operator', 'farmer');
  const operatorOnly = requireRole('operator');
  // The farmer confirms on their own phone, or the operator or the office answers for them.
  const confirmers = requireRole('farmer', 'operator', 'owner', 'staff');
  router.use(['/jobs', '/job-cards'], authenticate, noStore);

  router.get('/jobs', anyone, validate(jobListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listJobs(req.user!, req.validated?.query as JobListQuery));
  });

  router.post('/job-cards', operatorOnly, validate(jobCardStartSchema), async (req, res) => {
    res.status(201).json(await service.start(req.user!, req.validated?.body as JobCardStartInput));
  });

  router.get('/job-cards/:id', cardReaders, validate(idParamSchema, 'params'), async (req, res) => {
    res.json(await service.get(req.user!, (req.validated?.params as IdParam).id));
  });

  router.post(
    '/job-cards/:id/finish',
    operatorOnly,
    validate(idParamSchema, 'params'),
    validate(jobCardFinishSchema),
    async (req, res) => {
      res.json(
        await service.finish(
          req.user!,
          (req.validated?.params as IdParam).id,
          req.validated?.body as JobCardFinishInput,
        ),
      );
    },
  );

  router.post(
    '/job-cards/:id/photos',
    operatorOnly,
    validate(idParamSchema, 'params'),
    receivePhoto,
    async (req, res) => {
      if (!req.file)
        throw new HttpError(
          400,
          'Send one photo in the "photo" field',
          { photo: 'Choose a photo' },
          'BAD_PHOTO',
        );
      res
        .status(201)
        .json(await service.savePhoto(req.user!, (req.validated?.params as IdParam).id, req.file.buffer));
    },
  );

  router.get(
    '/job-cards/:id/photos',
    cardReaders,
    validate(idParamSchema, 'params'),
    validate(photoListQuerySchema, 'query'),
    async (req, res) => {
      res.json(
        await service.listPhotos(
          req.user!,
          (req.validated?.params as IdParam).id,
          req.validated?.query as PhotoListQuery,
        ),
      );
    },
  );

  router.delete(
    '/job-cards/:id/photos/:photoId',
    operatorOnly,
    validate(photoParamsSchema, 'params'),
    async (req, res) => {
      const { id, photoId } = req.validated?.params as PhotoParams;
      await service.removePhoto(req.user!, id, photoId);
      res.status(204).end();
    },
  );

  router.get(
    '/job-cards/:id/photos/:photoId/file',
    cardReaders,
    validate(photoParamsSchema, 'params'),
    async (req, res) => {
      const { id, photoId } = req.validated?.params as PhotoParams;
      const photo = await service.photoFile(req.user!, id, photoId);
      res.setHeader('Content-Type', photo.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(photo.path);
    },
  );

  router.post('/job-cards/:id/confirm', confirmers, validate(idParamSchema, 'params'), async (req, res) => {
    res.json(await service.confirm(req.user!, (req.validated?.params as IdParam).id));
  });

  router.post(
    '/job-cards/:id/dispute',
    confirmers,
    validate(idParamSchema, 'params'),
    validate(jobCardDisputeSchema),
    async (req, res) => {
      res.json(
        await service.dispute(
          req.user!,
          (req.validated?.params as IdParam).id,
          req.validated?.body as JobCardDisputeInput,
        ),
      );
    },
  );

  return router;
}
