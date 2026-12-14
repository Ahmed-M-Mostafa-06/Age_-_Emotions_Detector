/**
 * Decoder assets — serves the three.js Draco and Basis/KTX2 decoders from
 * node_modules at /decoders/draco/ and /decoders/basis/ (dev + preview), and
 * copies them into the build. Compressed avatar models (Draco meshes, KTX2
 * textures) then load WITHOUT internet, which matters for the hologram demo.
 * The files always match the installed three.js version, so nothing is
 * duplicated in /public.
 */
import fs from 'node:fs';
import path from 'node:path';

const SOURCES = {
  draco: 'node_modules/three/examples/jsm/libs/draco/gltf',
  basis: 'node_modules/three/examples/jsm/libs/basis',
};
const TYPES = { '.js': 'text/javascript', '.wasm': 'application/wasm' };

export default function decoderAssets() {
  let root = process.cwd();

  function resolve(url) {
    const m = /^\/decoders\/(draco|basis)\/([\w.-]+)$/.exec((url || '').split('?')[0]);
    if (!m) return null;
    const file = path.join(root, SOURCES[m[1]], m[2]);
    return fs.existsSync(file) ? file : null;
  }

  function middleware(req, res, next) {
    const file = resolve(req.url);
    if (!file) return next();
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(file).pipe(res);
    return undefined;
  }

  return {
    name: 'decoder-assets',
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    generateBundle() {
      for (const [dir, src] of Object.entries(SOURCES)) {
        const abs = path.join(root, src);
        if (!fs.existsSync(abs)) continue;
        for (const name of fs.readdirSync(abs)) {
          if (!/\.(js|wasm)$/.test(name)) continue;
          this.emitFile({ type: 'asset', fileName: `decoders/${dir}/${name}`, source: fs.readFileSync(path.join(abs, name)) });
        }
      }
    },
  };
}
