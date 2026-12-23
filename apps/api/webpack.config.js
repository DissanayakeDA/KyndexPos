const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { isAbsolute, join } = require('path');

const WORKSPACE_SCOPE = '@kyndex-pos/';

/**
 * Bundle only this app and the workspace libraries (`@kyndex-pos/*`, TypeScript
 * sources). Every npm package stays external and is loaded from node_modules
 * at runtime.
 *
 * Nx's default (`externalDependencies: 'all'`) only externalizes packages found
 * in the root node_modules. With pnpm, per-project dependencies (pg, pino,
 * @nestjs/terminus, ...) would then be bundled. That breaks pino's worker-thread
 * transports and pulls ESM-only code (`import.meta`) into this CommonJS bundle.
 *
 * Consequence: every npm package the API or its libraries use at runtime must be
 * listed in apps/api/package.json.
 */
function externalizeNpmPackages({ request }, callback) {
  const isBareSpecifier =
    typeof request === 'string' &&
    !request.startsWith('.') &&
    !request.startsWith('!') &&
    !isAbsolute(request);

  if (isBareSpecifier && !request.startsWith(WORKSPACE_SCOPE)) {
    return callback(null, `commonjs ${request}`);
  }
  callback();
}

module.exports = {
  output: {
    path: join(__dirname, 'dist'),
    clean: true,
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  externals: [externalizeNpmPackages],
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: ['./src/assets'],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: false,
      sourceMap: true,
      externalDependencies: 'none',
      mergeExternals: true,
    }),
  ],
};
