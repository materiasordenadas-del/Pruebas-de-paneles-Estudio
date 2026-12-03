// Compila el artefacto: fuente/artefacto/main.tsx → app.js + app.css, usando el código REAL del repo (../..) y, solo donde el
// repo no lo tiene (secuencia-pro), la carpeta fuente/. build.mjs redirige los módulos que dependen del motor o del disco.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const FUENTE = path.join(HERE, 'fuente');
const SIM = path.join(FUENTE, 'artefacto/simulados');
const TA = path.join(ROOT, 'Estudio/Talleres/taller-animacion/node_modules');
const esbuild = createRequire(path.join(TA, 'x.js'))('esbuild');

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
    build.onResolve({ filter: /^@real\// }, a => ({ path: file(path.join(ROOT, a.path.slice(6))) }));
    build.onResolve({ filter: /^(\.\.?\/|@\/)/ }, a => {
      const candidatos = a.path.startsWith('@/') ? [path.join(ROOT, a.path.slice(2)), path.join(FUENTE, a.path.slice(2))] : [path.resolve(a.resolveDir, a.path), ...(a.resolveDir.startsWith(FUENTE) ? [path.resolve(ROOT, path.relative(FUENTE, a.resolveDir), a.path)] : [])];
      for (const c of candidatos) {
        const f = file(c); if (!f) continue;
        const rel = path.relative(ROOT, f).replace(/\\/g, '/').replace(/\.(tsx?|js)$/, '');
        if (REDIRECT[rel]) return { path: path.join(SIM, REDIRECT[rel]) };
        return { path: f };
      }
      return undefined;
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(FUENTE, 'artefacto/main.tsx')], bundle: true, format: 'iife', jsx: 'automatic', minifyWhitespace: true, minifySyntax: true,
  loader: { '.json': 'json', '.module.css': 'local-css' }, nodePaths: [path.join(ROOT, 'node_modules'), TA],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' }, outfile: path.join(HERE, 'app.js'), logLevel: 'warning', plugins: [plugin], external: ['/*'],
  tsconfigRaw: { compilerOptions: { jsx: 'react-jsx' } },
});
console.log('app.js', fs.statSync(path.join(HERE, 'app.js')).size, 'app.css', fs.statSync(path.join(HERE, 'app.css')).size);
