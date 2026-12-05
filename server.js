import { getConfig } from './src/config/env.js';
import { createApp } from './src/app.js';

const config = getConfig();
const app = createApp({ config });

if (!process.env.VERCEL) {
  app.listen(config.port, () => {
    console.log(`Learnwise server running at http://localhost:${config.port} (${config.nodeEnv})`);
  });
}

export default app;
