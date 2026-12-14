import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import hologramRelay from './vite-plugins/hologramRelay.js'
import decoderAssets from './vite-plugins/decoderAssets.js'
import assistantProxy from './vite-plugins/assistantProxy.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  // Where the FastAPI backend runs. The browser always calls /api/... on THIS server and Vite forwards it,
  // so there is no CORS problem and the backend can be local (http://127.0.0.1:8010) or the Colab tunnel URL.
  // Set it with the BACKEND_URL environment variable (RUN_AGE_EMOTION.bat does it) or BACKEND_URL=... in .env
  const backendUrl = String(env.BACKEND_URL || 'http://127.0.0.1:8010').replace(/\/+$/, '');
  const apiProxy = {
    '/api': {
      target: backendUrl,
      changeOrigin: true,
      secure: false,
      rewrite: (p) => p.replace(/^\/api/, ''),
    },
  };
  console.log(`  [api] /api -> ${backendUrl}`);

  return {
  // Server-side only: AI / TTS keys from .env.local (no VITE_ prefix → never in the browser bundle).
  plugins: [react(), hologramRelay(), decoderAssets(), assistantProxy(env)],
  server: {
    port: 5173,
    // Listen on all network interfaces so the tablet (same Wi-Fi) can open
    // http://<this-computer-IPv4>:5173/hologram
    host: true,
    open: false,
    // allow opening the app through a tunnel URL (e.g. *.trycloudflare.com from the Colab notebook)
    allowedHosts: true,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    host: true,
    allowedHosts: true,
    proxy: apiProxy,
  },
  build: {
    // three.js + React Three Fiber is a large (but single, cacheable) bundle.
    chunkSizeWarningLimit: 1600,
  },
  };
})
