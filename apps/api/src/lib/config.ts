// Reads and checks environment settings once at start-up.

import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  DATABASE_URL: z.string().min(1).default('postgres://localhost:5432/agri_rental'),
  // The one origin allowed to call the API from a browser: scheme, host and port, no path.
  WEB_ORIGIN: z
    .url()
    .refine(
      (value) => new URL(value).origin === value,
      'WEB_ORIGIN must be an origin like http://localhost:5173, with no path or trailing slash',
    )
    .default('http://localhost:5173'),
  // OpenStreetMap village search for the farmer form (Photon). Empty switches it off.
  PLACE_SEARCH_URL: z.union([z.literal(''), z.url()]).default('https://photon.komoot.io/api/'),
  // Names the app to the map service, as its fair-use terms ask. Keep personal details out of it.
  PLACE_SEARCH_USER_AGENT: z.string().min(1).default('DhartiAgriRentals/1.0 (village search)'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters (generate one with: openssl rand -hex 32)')
    .refine(
      (value) => !value.toLowerCase().startsWith('change-me'),
      'JWT_SECRET is still the example value; generate a real one',
    ),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return envSchema.parse(env);
}
