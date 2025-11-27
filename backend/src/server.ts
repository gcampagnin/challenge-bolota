import { createApp } from './app';
import { buildConfig } from './config';

const startServer = async () => {
  const config = buildConfig();
  const app = await createApp(config);

  app.listen(config.port, () => {
    console.log('Server started', {
      port: config.port,
      environment: config.nodeEnv,
    });
  });
};

startServer().catch((error) => {
  console.error('Failed to start server', {
    error: error instanceof Error ? error.message : 'Unknown error',
  });
  process.exit(1);
});
