/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Dev only: POST a PNG data URL to /__shot?name=x and it is saved to .shots/x.png, so canvas
 *  captures can be checked when the browser window is in the background. */
const shots = (): Plugin => ({
  name: 'shots',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const name = (new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? 'shot').replace(/[^\w-]/g, '');
        mkdirSync('.shots', { recursive: true });
        writeFileSync(`.shots/${name}.png`, Buffer.from(body.replace(/^data:image\/\w+;base64,/, ''), 'base64'));
        res.end('ok');
      });
    });
  },
});

export default defineConfig({
  plugins: [shots()],
  // The tests are pure calculations that share no state, so the engine is designed once per worker, not per file.
  test: { isolate: false },
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), lab: resolve(import.meta.dirname, 'lab.html'), blueprints: resolve(import.meta.dirname, 'blueprints.html'), engine: resolve(import.meta.dirname, 'engine.html'), aircraft: resolve(import.meta.dirname, 'aircraft.html') } } },
});
