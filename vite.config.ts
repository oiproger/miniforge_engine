import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'apps/editor',
  base: './',
  plugins: [react()],
  assetsInclude: ['**/*.wasm'],
  optimizeDeps: { exclude: ['assimpjs'] },
  server: { host: '0.0.0.0', fs: { allow: [process.cwd()] } },
  build: {
    outDir: '../../dist/editor',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/monaco-editor')) return 'monaco'
          if (id.includes('node_modules/assimpjs')) return 'assimp'
          if (id.includes('node_modules/@dimforge/rapier3d-compat')) return 'rapier'
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) return 'react'
          return undefined
        },
      },
    },
  },
})
