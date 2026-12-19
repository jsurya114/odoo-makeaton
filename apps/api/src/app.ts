// Builds the Express app and mounts routes. No start-up here, so tests can use it directly.

import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import { healthRouter } from './modules/health/health.routes.ts';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', healthRouter());
  // Feature modules are mounted here as they land, for example app.use('/api', farmersRouter(db)).

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
