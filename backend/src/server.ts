import { createApp } from './app';
import { buildConfig } from './config';
import { structuredLogger } from './infra/monitoring';

const startServer = async () => {
  const config = buildConfig();
  const app = await createApp(config);

  app.listen(config.port, () => {
    structuredLogger.info('Server started', {
      eventType: 'server_start',
      port: config.port,
      environment: config.nodeEnv,
    });
  });
};

startServer().catch((error) => {
  structuredLogger.error('Failed to start server', {
    eventType: 'server_start_error',
    error: error instanceof Error ? error.message : 'Unknown error',
  });
  process.exit(1);
});
