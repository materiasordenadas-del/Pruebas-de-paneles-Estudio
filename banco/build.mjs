// Compila banco/artefacto/main.tsx → app.js + app.css (en la raíz del repo).
// La raíz de este repo es un ESPEJO 1:1 de los archivos reales (ver ESPEJO.json): `@/x` resuelve a <raíz>/x, igual que en la app.
// Solo 5 módulos dependen del motor 3D o del disco y se sustituyen por los de banco/artefacto/simulados (tabla REDIRECT).
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SIM = path.join(HERE, 'artefacto/simulados');
const esbuild = createRequire(path.join(ROOT, 'x.js'))('esbuild');

const REDIRECT = {
  'components/world-lexicon/studio/hooks/useStudioEngineBridge': 'useStudioEngineBridge.ts',
  'components/world-lexicon/studio/hooks/useStoryPersistence': 'useStoryPersistence.ts',
  'components/world-lexicon/studio/hooks/useStudioWorkshops': 'useStudioWorkshops.ts',
  'components/world-lexicon/StudioWorkshop': 'StudioWorkshop.tsx',
  'components/world-lexicon/StudioTimeline': 'StudioTimelineSwitch.tsx',
};
const EXT = ['', '.tsx', '.ts', '.js', '.json', '.css', '/index.tsx', '/index.ts', '/index.js'];
const file = base => { for (const e of EXT) { const f = base + e; if (fs.existsSync(f) && fs.statSync(f).isFile()) return f; } return null; };

const plugin = {
  name: 'estudio-banco',
  setup(build) {
    build.onResolve({ filter: /^\/[^/]/ }, a => {
      if (a.kind === 'entry-point' || fs.existsSync(a.path)) return undefined;
      return { path: a.path, external: true };
    }); // /story-studio/x.png etc.: URLs absolutas del sitio, se dejan tal cual
    build.onResolve({ filter: /^@real\// }, a => ({ path: file(path.join(ROOT, a.path.slice(6))) })); // sin redirección: el módulo real
    build.onResolve({ filter: /^(\.\.?\/|@\/)/ }, a => {
      const base = a.path.startsWith('@/') ? path.join(ROOT, a.path.slice(2)) : path.resolve(a.resolveDir, a.path);
      const rel = path.relative(ROOT, base).replace(/\\/g, '/').replace(/\.(tsx?|js)$/, '');
      if (REDIRECT[rel]) return { path: path.join(SIM, REDIRECT[rel]) }; // el real no se espeja: depende del motor/disco
      const f = file(base);
      return f ? { path: f } : undefined;
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(HERE, 'artefacto/main.tsx')], bundle: true, format: 'iife', jsx: 'automatic', minifyWhitespace: true, minifySyntax: true,
  loader: { '.json': 'json', '.module.css': 'local-css' }, nodePaths: [path.join(ROOT, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' }, outfile: path.join(ROOT, 'app.js'), logLevel: 'warning', plugins: [plugin],
  tsconfigRaw: { compilerOptions: { jsx: 'react-jsx' } },
});
console.log('app.js', fs.statSync(path.join(ROOT, 'app.js')).size, 'app.css', fs.statSync(path.join(ROOT, 'app.css')).size);
