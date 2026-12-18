import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Open the app in Google Chrome when the dev server starts (`npm start` in the root,
// or `npm run dev -- --open`). Set BROWSER yourself to use another browser.
if (!process.env.BROWSER) {
  process.env.BROWSER =
    process.platform === 'win32' ? 'chrome' : process.platform === 'darwin' ? 'google chrome' : 'google-chrome';
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    // Forward API calls, the live event stream and product images to the backend.
    proxy: {
      '/api': { target: 'http://localhost:5100', changeOrigin: true },
      '/files': { target: 'http://localhost:5100', changeOrigin: true },
      '/avatars': { target: 'http://localhost:5100', changeOrigin: true }
    }
  }
});
