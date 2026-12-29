import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Writes dist/sw.js from src/sw.js: every built file with a fingerprint, so that the browser keeps the whole game and loads only what changed. */
const offline = (): Plugin => {
  let out = 'dist';
  return {
    name: 'offline', apply: 'build', configResolved(c) { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? all(join(dir, f.name)) : [join(dir, f.name)]));
      const list = all(out).map((f): [string, string] => [relative(out, f).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10)]).filter(([f]) => !/^(sw\.js|sample\.html|assets\/sample-.*)$/.test(f) && !/(^|\/)\.|\.map$/.test(f)).sort();
      const version = createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 10);
      writeFileSync(join(out, 'sw.js'), readFileSync('src/sw.js', 'utf8').replace('__VERSION__', () => version).replace('__FILES__', () => JSON.stringify(list)));
    },
  };
};
// index.html is the main menu, hospital.html the hospital, park.html the fun park, sample.html the approved graphics sample.
export default defineConfig({ plugins: [offline()], build: { chunkSizeWarningLimit: 1500, rolldownOptions: { input: ['index.html', 'hospital.html', 'park.html', 'sample.html'] } } });
