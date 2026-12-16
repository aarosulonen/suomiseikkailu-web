import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';

const webRoot = fileURLToPath(new URL('./web/', import.meta.url));
const assetRoot = fileURLToPath(new URL('./assets/exported/', import.meta.url));
const host = '127.0.0.1';
const port = 8765;

export function createApp(exportedAssets = assetRoot) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/assets/exported', express.static(exportedAssets, { index: false, redirect: false }));
  app.use(express.static(webRoot, { redirect: false }));
  return app;
}

if (import.meta.main) {
  const assets = await stat(assetRoot).catch(error => {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  });
  if (!assets?.isDirectory()) {
    console.warn('Missing assets/exported/. Follow the media setup instructions in README.md to extract the images and audio.');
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
