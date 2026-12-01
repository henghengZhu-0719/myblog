import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Derive the worker cache version from the actual hashed production bundle.
function versionWorker() {
  return { name: 'myblog-version-worker', apply: 'build', generateBundle(_, bundle) {
    const source = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8');
    const hash = createHash('sha256').update(source);
    for (const name of Object.keys(bundle).sort()) {
      const item = bundle[name];
      hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
    }
    const version = hash.digest('hex').slice(0, 16);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__BUILD_VERSION__', version) });
  }};
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), versionWorker()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        headers: { 'X-MyBlog-Access': 'manage' },
      }
    }
  }
})
