import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as archiverNs from 'archiver';

const ZipArchiveCtor = archiverNs.ZipArchive ?? archiverNs.default;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Fixed curated source allowlist — mirrors scripts/source-archive.py; never includes secrets, DB, uploads, node_modules, or build outputs.
const ALLOWED_FOLDERS = ['src', 'shared', 'server', 'cloudflare', 'catalog', 'public', 'tests', 'scripts'];
const ALLOWED_ROOT_FILES = [
  'package.json',
  'package-lock.json',
  'README.md',
  'LICENSE',
  'index.html',
  'server.ts',
  'vite.config.ts',
  'tsconfig.json',
  'worker-configuration.d.ts',
  'wrangler.jsonc',
  'CLOUDFLARE.md',
  '.gitignore',
  '.env.example',
];

const EXCLUDED_EXTENSIONS = new Set([
  '.db',
  '.db-wal',
  '.db-shm',
  '.sqlite',
  '.log',
  '.pem',
  '.key',
  '.jks',
  '.keystore',
  '.p12',
  '.pfx',
]);

function shouldExclude(relPath, fileName) {
  const normalized = relPath.replace(/\\/g, '/');
  if (fileName === 'source-archive.json') return true;
  if (fileName.startsWith('.dev.vars')) return true;
  if (fileName.startsWith('.env') && fileName !== '.env.example') return true;
  if (fileName.endsWith('.db-wal') || fileName.endsWith('.db-shm')) return true;
  if (normalized.includes('/node_modules/') || normalized.startsWith('node_modules/')) return true;
  if (normalized.includes('/dist/') || normalized.startsWith('dist/')) return true;
  if (normalized.includes('/.cf-build/') || normalized.startsWith('.cf-build/')) return true;
  const ext = path.extname(fileName).toLowerCase();
  if (EXCLUDED_EXTENSIONS.has(ext)) return true;
  return false;
}

function collectFiles(dirPath, out) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.cf-build', '.git', 'data', 'logs'].includes(entry.name)) continue;
      collectFiles(full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (!shouldExclude(rel, entry.name)) {
        out.add(full);
      }
    }
  }
}

const fileSet = new Set();
for (const f of ALLOWED_ROOT_FILES) {
  const full = path.join(root, f);
  if (fs.existsSync(full) && fs.statSync(full).isFile() && !shouldExclude(f, f)) {
    fileSet.add(full);
  }
}
for (const folder of ALLOWED_FOLDERS) {
  collectFiles(path.join(root, folder), fileSet);
}

const sortedFiles = Array.from(fileSet).sort((a, b) =>
  path.relative(root, a).localeCompare(path.relative(root, b))
);

const chunks = [];
await new Promise((resolve, reject) => {
  const archive = new ZipArchiveCtor({ zlib: { level: 6 } });
  archive.on('data', (chunk) => chunks.push(chunk));
  archive.on('error', reject);
  archive.on('end', resolve);

  for (const fullPath of sortedFiles) {
    const relName = path.relative(root, fullPath).replace(/\\/g, '/');
    archive.file(fullPath, { name: relName });
  }
  archive.finalize();
});

const zipBuffer = Buffer.concat(chunks);
const target = path.join(root, 'cloudflare', 'source-archive.json');
fs.writeFileSync(target, JSON.stringify({ base64: zipBuffer.toString('base64') }), 'utf8');

console.log(
  `Packaged curated project source: ${sortedFiles.length} files, ${zipBuffer.length} bytes (PK header: ${zipBuffer.subarray(0, 2).toString('ascii')})`
);
