// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Vendored Reacticx components (copied in by the reacticx CLI/MCP). Keep them close to
    // upstream so they can be re-diffed; relax the rules their patterns trip.
    files: ['src/shared/**'],
    rules: {
      'react/display-name': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
    },
  },
]);
