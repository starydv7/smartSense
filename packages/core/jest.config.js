/**
 * Core is framework-independent, so it is tested in a plain Node environment
 * with a minimal Babel transform (no React Native or Expo presets).
 *
 * @type {import('jest').Config}
 */
module.exports = {
  displayName: 'core',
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
