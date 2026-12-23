import { app } from './app.js';
import { config } from './config.js';
import { attachLive } from './live.js';

const server = app.listen(config.port, () => {
  console.log(`Server running on http://localhost:${config.port}`);
});
attachLive(server);
