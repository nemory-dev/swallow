import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

/** Prepare build resources; the app never downloads or caches OCR data at runtime. */
export async function preparePdfWorker(root) {
  const destination = join(root, 'dist-electron/native/pdf-runtime');
  await mkdir(destination, { recursive: true });
  for (const name of ['worker.mjs', 'runtime.mjs']) await copyFile(join(root, 'native/windows-pdf', name), join(destination, name));
  return destination;
}

export async function prepareWindowsPdf(root) {
  const destination = await preparePdfWorker(root);
  await mkdir(join(destination, 'tessdata'), { recursive: true });
  for (const lang of ['kor', 'eng']) {
    await copyFile(join(root, 'node_modules/@tesseract.js-data', lang, '4.0.0_best_int', `${lang}.traineddata.gz`), join(destination, 'tessdata', `${lang}.traineddata.gz`));
  }
  return destination;
}
