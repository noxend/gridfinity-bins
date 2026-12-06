import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The dev server hands /api to apps/server, on the port that server reads from PORT.
const api = `http://127.0.0.1:${process.env.PORT ?? 8765}`

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': api,
    },
  },
})
