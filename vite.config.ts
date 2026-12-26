import { defineConfig } from 'vite';

// index.html is the game, sample.html the approved graphics sample.
export default defineConfig({ build: { chunkSizeWarningLimit: 1500, rolldownOptions: { input: ['index.html', 'sample.html'] } } });
