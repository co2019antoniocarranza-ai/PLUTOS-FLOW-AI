
import { mkdir, copyFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(root, '..', 'src');
const output = path.join(root, '..', 'dist');

async function build() {
  console.log('Building PLUTOS FLOW AI 0.0.1...');

  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });

  await copyFile(
    path.join(source, 'index.html'),
    path.join(output, 'index.html')
  );

  await copyFile(
    path.join(source, 'styles.css'),
    path.join(output, 'styles.css')
  );

  await copyFile(
    path.join(source, 'app.js'),
    path.join(output, 'app.js')
  );

  console.log('Build completed successfully.');
}

build().catch((error) => {
  console.error('Build failed:', error);
  process.exit(1);
});
