#!/usr/bin/env node
// Validates the internal dependency graph against the rules in docs/ARCHITECTURE.md.
//
// Checks that:
//   1. Each workspace declares only allowed @smartsense/* dependencies.
//   2. Every @smartsense/* import in source code is declared in package.json.
//   3. The declared graph has no cycles.
//
// Usage: node scripts/check-dependencies.mjs

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Allowed internal dependencies per workspace package. */
const allowed = {
  '@smartsense/types': [],
  '@smartsense/core': ['@smartsense/types'],
  '@smartsense/ui': ['@smartsense/core', '@smartsense/types'],
  '@smartsense/platform': ['@smartsense/core', '@smartsense/types'],
  '@smartsense/database': ['@smartsense/core', '@smartsense/types'],
  '@smartsense/questionnaire': [
    '@smartsense/core',
    '@smartsense/types',
    '@smartsense/ui',
    '@smartsense/database',
  ],
  mobile: [
    '@smartsense/core',
    '@smartsense/types',
    '@smartsense/ui',
    '@smartsense/platform',
    '@smartsense/database',
    '@smartsense/questionnaire',
  ],
};

const workspaceDirs = ['apps', 'packages'].flatMap((group) =>
  readdirSync(join(root, group))
    .map((name) => join(root, group, name))
    .filter((dir) => statSync(dir).isDirectory()),
);

const sourceExtensions = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const ignoredDirs = new Set(['node_modules', '.expo', 'android', 'ios', 'dist', 'coverage']);
const importPattern =
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"](@smartsense\/[^'"/]+)/g;

function listSourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return ignoredDirs.has(entry.name) ? [] : listSourceFiles(join(dir, entry.name));
    }
    return sourceExtensions.test(entry.name) ? [join(dir, entry.name)] : [];
  });
}

const errors = [];
const graph = new Map();

for (const dir of workspaceDirs) {
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const { name } = manifest;
  const rel = relative(root, dir);

  if (!(name in allowed)) {
    errors.push(
      `${rel}: workspace "${name}" has no dependency rule in scripts/check-dependencies.mjs.`,
    );
    continue;
  }

  const declared = Object.keys({
    ...manifest.dependencies,
    ...manifest.peerDependencies,
  }).filter((dep) => dep.startsWith('@smartsense/'));
  graph.set(name, declared);

  for (const dep of declared) {
    if (!allowed[name].includes(dep)) {
      errors.push(`${rel}: "${name}" must not depend on "${dep}".`);
    }
  }
  for (const dep of Object.keys(manifest.devDependencies ?? {})) {
    if (dep.startsWith('@smartsense/') && !allowed[name].includes(dep)) {
      errors.push(`${rel}: "${name}" must not depend on "${dep}" (devDependency).`);
    }
  }

  for (const file of listSourceFiles(dir)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(importPattern)) {
      const imported = match[1];
      if (imported === name) continue;
      if (!declared.includes(imported)) {
        errors.push(
          `${relative(root, file)}: imports "${imported}" but "${name}" does not declare it.`,
        );
      }
    }
  }
}

// Cycle detection over the declared graph.
const state = new Map();
function visit(node, path) {
  if (state.get(node) === 'done') return;
  if (state.get(node) === 'active') {
    errors.push(`Dependency cycle: ${[...path, node].join(' -> ')}`);
    return;
  }
  state.set(node, 'active');
  for (const next of graph.get(node) ?? []) visit(next, [...path, node]);
  state.set(node, 'done');
}
for (const node of graph.keys()) visit(node, []);

if (errors.length > 0) {
  console.error('Dependency rule violations:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Dependency rules OK (${graph.size} workspaces checked).`);
for (const [name, deps] of graph) {
  console.log(`  ${name} -> ${deps.length === 0 ? '(none)' : deps.join(', ')}`);
}
