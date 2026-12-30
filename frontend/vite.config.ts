import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const API = 'http://127.0.0.1:8471'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    // A API só aceita a própria origem. Em desenvolvimento, quem fala com ela é este proxy.
    proxy: {
      '/api': { target: API, changeOrigin: true, headers: { origin: API } },
    },
  },
  preview: { host: '127.0.0.1', port: 5174 },
  build: { assetsInlineLimit: 0 },
  test: { environment: 'jsdom', setupFiles: './src/test-setup.ts', css: false },
})
