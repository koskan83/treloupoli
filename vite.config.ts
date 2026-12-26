import { defineConfig } from 'vite';

// index.html is the hospital, park.html the fun park, sample.html the approved graphics sample.
export default defineConfig({ build: { chunkSizeWarningLimit: 1500, rolldownOptions: { input: ['index.html', 'park.html', 'sample.html'] } } });
