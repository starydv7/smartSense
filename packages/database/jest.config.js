/**
 * The engine is framework-independent, so it is tested in Node against a real
 * SQLite database (Node's built-in `node:sqlite`) through the same driver interface
 * the Expo adapter implements.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  displayName: 'database',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  transform: {
    '^.+\\.ts$': [
      'babel-jest',
      {
        configFile: false,
        babelrc: false,
        presets: [
          ['@babel/preset-env', { targets: { node: 'current' } }],
          '@babel/preset-typescript',
        ],
      },
    ],
  },
};
