import { getConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';

const config = getConfig();
const app = createApp({ config });

export default app;
