import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const webRoot = fileURLToPath(new URL('./web/', import.meta.url));
const assetRoot = fileURLToPath(new URL('./assets/exported/', import.meta.url));
const host = '127.0.0.1';
const port = 8765;

export function createApp(exportedAssets = assetRoot, browserFiles = webRoot) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/assets/exported', express.static(exportedAssets, { index: false, redirect: false }));
  app.use(express.static(browserFiles, { redirect: false }));
  return app;
}

if (import.meta.main) {
  if (!existsSync(join(webRoot, 'game-data.json')) ||
      !existsSync(join(assetRoot, 'INTFACE/INTFACE/5_map.png'))) {
    console.error('Game data or media is missing. Follow README.md, run npm run setup, then restart with npm start.');
    process.exit(1);
  }

  createApp().listen(port, host, error => {
    if (error) {
      console.error(error.code === 'EADDRINUSE'
        ? `Port ${port} is already in use. Stop the server using that port and try again.`
        : error.message);
      process.exitCode = 1;
      return;
    }
    console.log(`Suomi-seikkailu is running at http://${host}:${port}/`);
  });
}
