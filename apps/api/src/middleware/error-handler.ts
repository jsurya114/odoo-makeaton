// The single place errors become responses: { error, code, fields? }. Raw database errors never reach the client.

import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { mapDatabaseError } from '../lib/db-errors.ts';
import { HttpError } from '../lib/http-error.ts';
import { logger } from '../lib/logger.ts';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'Not found'));
};

function isBodyParserError(error: unknown, type: string): boolean {
  return typeof error === 'object' && error !== null && (error as { type?: string }).type === type;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let httpError: HttpError;

  if (error instanceof HttpError) {
    httpError = error;
  } else if (isBodyParserError(error, 'entity.parse.failed')) {
    httpError = new HttpError(400, 'The request body is not valid JSON', undefined, 'BAD_JSON');
  } else if (isBodyParserError(error, 'entity.too.large')) {
    httpError = new HttpError(413, 'The request body is too large', undefined, 'TOO_LARGE');
  } else if (error instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join('.') || 'body'] ??= issue.message;
    httpError = new HttpError(400, 'Please correct the highlighted fields', fields, 'VALIDATION');
  } else {
    httpError = mapDatabaseError(error) ?? new HttpError(500, 'Something went wrong. Please try again.');
    if (httpError.status === 500) logger.error('Unexpected error', { error: String(error) });
  }

  res.status(httpError.status).json({
    error: httpError.message,
    code: httpError.code,
    ...(httpError.fields ? { fields: httpError.fields } : {}),
  });
};
