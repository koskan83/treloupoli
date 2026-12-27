import { defineConfig } from 'vite';

// index.html is the main menu, hospital.html the hospital, park.html the fun park, sample.html the approved graphics sample.
export default defineConfig({ build: { chunkSizeWarningLimit: 1500, rolldownOptions: { input: ['index.html', 'hospital.html', 'park.html', 'sample.html'] } } });
