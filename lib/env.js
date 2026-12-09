import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Zero-dependency .env loader with multi-line support (quoted values & multi-line JSON).
 * Loaded first by server.js so env vars are available before any other module initializes.
 * Does not overwrite variables already set in process.env.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KEY_RE = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

function parseEnv(raw) {
  const out = {};
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = lines[i].match(KEY_RE);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();

    // Multi-line quoted value
    if ((val.startsWith('"') && !val.endsWith('"')) || (val.startsWith("'") && !val.endsWith("'")) || val === '"' || val === "'") {
      const q = val[0];
      const buf = [val.slice(1)];
      while (++i < lines.length) {
        const line = lines[i];
        if (line.trimEnd().endsWith(q)) {
          buf.push(line.trimEnd().slice(0, -1));
          break;
        }
        buf.push(line);
      }
      val = buf.join('\n');
    } else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).replace(/\\n/g, '\n');
    } else if (val.startsWith('{') && !val.endsWith('}')) {
      // Multi-line JSON object (e.g. FIREBASE_SERVICE_ACCOUNT pasted raw)
      const buf = [val];
      let depth = 0;
      for (const ch of val) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      while (depth > 0 && ++i < lines.length) {
        const line = lines[i];
        buf.push(line);
        for (const ch of line) {
          if (ch === '{') depth++;
          else if (ch === '}') depth--;
        }
      }
      val = buf.join('\n');
    }

    out[key] = val;
  }
  return out;
}

for (const name of ['.env.local', '.env']) {
  const file = `${ROOT}/${name}`;
  if (!existsSync(file)) continue;
  const parsed = parseEnv(readFileSync(file, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
}
