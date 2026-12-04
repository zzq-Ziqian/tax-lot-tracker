import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { localStoragePlugin } from './server/storagePlugin';

export default defineConfig({
  plugins: [react(), tailwindcss(), localStoragePlugin()],
});
