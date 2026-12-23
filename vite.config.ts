import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import path from 'node:path';

function missingModelAsset404() {
  const guard = (root: string) => (req: { url?: string }, res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string) => void }, next: () => void): void => {
    let pathname: string;
    try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://vite.local').pathname); }
    catch { return next(); }
    if (!/\.(?:bin|gltf|glb)$/i.test(pathname)) return next();
    const relative = pathname.replace(/^\/+/, '');
    const filename = path.resolve(root, relative);
    if (!filename.startsWith(path.resolve(root) + path.sep) || existsSync(filename)) return next();
    res.statusCode = 404;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('3D model asset not found');
  };
  return {
    name: 'missing-model-asset-404',
    configureServer(server: { config: { publicDir: string }; middlewares: { use: (handler: ReturnType<typeof guard>) => void } }) {
      server.middlewares.use(guard(server.config.publicDir));
    },
    configurePreviewServer(server: { config: { root: string; build: { outDir: string } }; middlewares: { use: (handler: ReturnType<typeof guard>) => void } }) {
      server.middlewares.use(guard(path.resolve(server.config.root, server.config.build.outDir)));
    },
  };
}

export default defineConfig({
  plugins: [missingModelAsset404()],
  build: {
    // Three.js includes the WebGL renderer and post-processing shaders in one vendor chunk.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/cannon-es/')) return 'physics';
        },
      },
    },
  },
});
