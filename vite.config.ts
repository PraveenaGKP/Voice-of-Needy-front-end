import {defineConfig} from 'vite'

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/')) {
            if (/\/(react|react-dom|scheduler)\//.test(id)) return 'react'
            if (!id.includes('/lucide-react/')) return 'charts'
          }
        }
      }
    }
  }
})
