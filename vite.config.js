import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  build: {
    // The page scripts use top-level await, which needs ES2022.
    target: 'es2022',
    // Build every page, not only index.html.
    rollupOptions: {
      input: {
        home: resolve(root, 'index.html'),
        login: resolve(root, 'pages/login.html'),
        register: resolve(root, 'pages/register.html'),
        saved: resolve(root, 'pages/saved.html'),
        admin: resolve(root, 'pages/admin.html'),
        space: resolve(root, 'pages/space.html'),
        bookings: resolve(root, 'pages/bookings.html'),
        terms: resolve(root, 'pages/terms.html'),
      },
    },
  },
})
