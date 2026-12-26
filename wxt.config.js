import { defineConfig } from 'wxt';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';

// Get __dirname equivalent in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-vue'],

  extensionApi: 'chrome',
  srcDir: 'src',

  vite: () => ({
    plugins: [tailwindcss()],
    worker: {
      plugins: () => [{
        name: 'marukyu-worker-build',
        configResolved(config) {
          // WXT appends the entrypoint return value (e.g. "vueApp;") for
          // executeScript. That variable does not exist inside a worker.
          if (config.esbuild) config.esbuild = { ...config.esbuild, footer: '' };
        },
      }],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '~': path.resolve(__dirname, './src'),
        '@@': path.resolve(__dirname, '.'),
        '~~': path.resolve(__dirname, '.'),
      },
    },
  }),

  manifest: ({ browser }) => ({
    name: '⑨ Marukyu Marble',
    description: 'Wplace.live template overlay tool. Named after Marukyu from Touhou Project. Fan-made derivative work.',
    version: '0.91.2',
    // Firefox needs a stable add-on ID to provide storage.sync between runs.
    browser_specific_settings: browser === 'firefox' ? {
      gecko: { id: '{6063830c-b527-43b8-b55a-4d1ea1e3e860}' },
    } : undefined,
    permissions: [
      'storage',
    ],
    host_permissions: [
      '*://*.wplace.live/*',
      '*://*.wplace.lol/*',
    ],
    web_accessible_resources: [
      {
        // MAIN world unlisted scripts:
        // - api-interceptor.js: Intercepts fetch for API data
        // - vue-app.js: Vue app running in MAIN world for Vue DevTools detection
        resources: ['api-interceptor.js', 'vue-app.js'],
        matches: ['*://*.wplace.live/*', '*://*.wplace.lol/*'],
      },
    ],
  }),
});
