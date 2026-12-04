#!/usr/bin/env node
/**
 * Client/Server Boundary Checker for TM Document
 * Verifies that `'use client'` modules never import server-only dependencies
 * (firebase-admin, mongoose, @tuanmjnh/tm-mongo, node:fs, server/* helpers).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['app', 'components', 'lib', 'shared'];
const EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);

const FORBIDDEN_CLIENT_IMPORTS = [
  /^firebase-admin(?:\/|$)/,
  /^mongoose(?:\/|$)/,
  /^@tuanmjnh\/tm-mongo(?:\/|$)/,
  /^@\/lib\/server\//,
  /^@\/server\//,
  /^node:(?:fs|child_process|crypto|net|tls|dns|os|path)$/,
];

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else if (EXTS.has(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}

function isClientModule(source) {
  const head = source.slice(0, 400);
  return /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use client['"];?/m.test(head);
}

function extractImportSpecifiers(source) {
  const results = [];
  const staticRe = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicRe = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const re of [staticRe, dynamicRe]) {
    let match;
    while ((match = re.exec(source)) !== null) {
      results.push(match[1]);
    }
  }
  return results;
}

const violations = [];
let scannedClientFiles = 0;

for (const relDir of SCAN_DIRS) {
  const files = walk(path.join(ROOT, relDir));
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    if (!isClientModule(content)) continue;
    scannedClientFiles++;
    const specifiers = extractImportSpecifiers(content);
    for (const spec of specifiers) {
      if (FORBIDDEN_CLIENT_IMPORTS.some((rx) => rx.test(spec))) {
        violations.push({
          file: path.relative(ROOT, filePath),
          specifier: spec,
        });
      }
    }
  }
}

if (violations.length > 0) {
  console.error('❌ Client boundary violations detected:');
  for (const v of violations) {
    console.error(`  - ${v.file} imports server-only module "${v.specifier}"`);
  }
  process.exit(1);
}

console.log(`✅ Client boundary check passed (${scannedClientFiles} client modules scanned).`);
