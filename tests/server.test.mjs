import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../server.mjs';

test('serves the game at the root and only exposes the web and asset directories', async t => {
  const assets = await mkdtemp(join(tmpdir(), 'suomiseikkailu-assets-'));
  t.after(() => rm(assets, { recursive: true, force: true }));
  const wav = Buffer.from('RIFF0000WAVE');
  await writeFile(join(assets, 'test sound.wav'), wav);

  const web = join(assets, 'web');
  await mkdir(web);
  const files = await readdir(new URL('../web/', import.meta.url));
  const modules = files.filter(file => file.endsWith('.mjs'));
  for (const file of ['index.html', 'app.js', 'style.css', ...modules]) {
    await copyFile(new URL(`../web/${file}`, import.meta.url), join(web, file));
  }
  await writeFile(join(web, 'game-data.json'), '{"towns":[]}');
  const server = createApp(assets, web).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;

  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Suomi-seikkailu/);
  const scriptPath = html.match(/<script type="module" src="([^"]+)"/)?.[1];
  assert.ok(scriptPath);

  for (const [path, contentType] of [
    [scriptPath, /javascript/],
    ...modules.map(file => [file, /javascript/]),
    ['style.css', /text\/css/],
    ['game-data.json?v=8', /application\/json/],
  ]) {
    const response = await fetch(new URL(path, page.url), { method: 'HEAD' });
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), contentType, path);
  }

  const audio = await fetch(`${origin}/assets/exported/test%20sound.wav`, {
    headers: { Range: 'bytes=0-3' },
  });
  assert.equal(audio.status, 206);
  assert.match(audio.headers.get('content-type'), /^audio\//);
  assert.equal(audio.headers.get('content-range'), `bytes 0-3/${wav.length}`);
  assert.equal(await audio.text(), 'RIFF');

  for (const path of ['/web/', '/SUOMI.iso', '/.git/config', '/package.json', '/assets/exported/missing.wav']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 404, path);
    await response.body.cancel();
  }
});
