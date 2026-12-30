// SPDX-License-Identifier: MPL-2.0
import { resolve } from 'node:path';
import { build } from 'esbuild';

// Keep the app's @ alias and any reactive test helpers in the same Vue instance.
export async function loadSource(contents, plugins = []) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: resolve('.') },
    alias: { '@@': resolve('.'), '@': resolve('src') },
    bundle: true,
    plugins,
    format: 'esm',
    write: false,
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  );
}
