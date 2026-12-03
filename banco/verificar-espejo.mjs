// Compara este espejo con el repo REAL, archivo a archivo (sha256).  Uso: node banco/verificar-espejo.mjs <ruta-al-repo-real>
// - archivos_reales: deben ser idénticos al real (si el real cambió después, aparecen como CAMBIADO EN EL REAL: re-espejar antes de seguir).
// - archivos_nuevos: lo que aún NO existe en el real (Secuencia Pro). Son las modificaciones a integrar.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const AQUI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const real = process.argv[2]; if (!real) { console.error('Uso: node banco/verificar-espejo.mjs <ruta-al-repo-real>'); process.exit(2); }
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const E = JSON.parse(fs.readFileSync(path.join(AQUI, 'ESPEJO.json'), 'utf8'));
let mal = 0;
for (const rel of Object.keys(E.archivos_reales)) {
  const r = path.join(real, rel), m = path.join(AQUI, rel);
  if (!fs.existsSync(r)) { console.log('FALTA EN EL REAL  ', rel); mal++; continue; }
  if (sha(m) !== E.archivos_reales[rel]) { console.log('MODIFICADO EN EL BANCO (no debe)', rel); mal++; }
  else if (sha(r) !== E.archivos_reales[rel]) { console.log('CAMBIADO EN EL REAL', rel); mal++; }
}
for (const rel of E.archivos_nuevos) console.log(fs.existsSync(path.join(real, rel)) ? 'YA EXISTE EN EL REAL (revisar diff)' : 'nuevo (a integrar)       ', rel);
console.log(mal ? `\n${mal} archivo(s) del espejo no coinciden.` : `\nEspejo 1:1 con el real: ${Object.keys(E.archivos_reales).length} archivos idénticos.`);
process.exit(mal ? 1 : 0);
