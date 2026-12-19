// Start-up only: read settings, listen on the port.

import { createApp } from './app.ts';
import { loadConfig } from './lib/config.ts';
import { logger } from './lib/logger.ts';

const config = loadConfig();
createApp().listen(config.PORT, () => {
  logger.info('API listening', { port: config.PORT });
});
