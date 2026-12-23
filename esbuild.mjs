import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');

/** @type {esbuild.BuildOptions} */
const extensionConfig = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  sourcemap: true,
  logLevel: 'info',
};

/** @type {esbuild.BuildOptions} */
const webviewConfig = {
  entryPoints: ['src/webview/main.tsx'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/webview.js',
  sourcemap: true,
  loader: {
    '.svg': 'text',
    '.png': 'dataurl',
  },
  logLevel: 'info',
};

/** @type {esbuild.BuildOptions} */
const standaloneUiConfig = {
  entryPoints: ['src/webview/standalone.tsx'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/agent-view-ui.js',
  sourcemap: true,
  loader: {
    '.svg': 'text',
    '.png': 'dataurl',
  },
  logLevel: 'info',
};

if (watch) {
  const [extCtx, webCtx, uiCtx] = await Promise.all([
    esbuild.context(extensionConfig),
    esbuild.context(webviewConfig),
    esbuild.context(standaloneUiConfig),
  ]);
  await Promise.all([extCtx.watch(), webCtx.watch(), uiCtx.watch()]);
  console.log('Watching extension, webview, and standalone UI bundles...');
} else {
  await Promise.all([
    esbuild.build(extensionConfig),
    esbuild.build(webviewConfig),
    esbuild.build(standaloneUiConfig),
  ]);
}
