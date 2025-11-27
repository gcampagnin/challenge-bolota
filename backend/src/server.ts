import { createApp } from './app';
import { buildConfig } from './config';

const config = buildConfig();
const app = createApp(config);

app.listen(config.port, () => {
  console.log('Server started', {
    port: config.port,
    environment: config.nodeEnv,
  });
});
