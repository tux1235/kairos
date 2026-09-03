#!/usr/bin/env node
// SSD §8.4 / packages/contracts/openapi.yaml's own header: "CI runs an OpenAPI diff and fails
// on an unannounced breaking change." This is that diff. It compares two versions of the
// contract (base, from the PR's target branch; head, the working copy) and flags changes that
// would break a client already generated against base.
//
// Usage: node scripts/openapi-breaking-diff.mjs <base-file> <head-file>
// Exits 1 if any breaking change is found, after printing every finding. Exits 0 (with a
// note) if either file is missing — a brand-new contract has no prior client to break.

import { readFileSync, existsSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';

const [, , basePath, headPath] = process.argv;

if (!basePath || !headPath) {
  console.error('Usage: openapi-breaking-diff.mjs <base-file> <head-file>');
  process.exit(2);
}

if (!existsSync(basePath) || !existsSync(headPath)) {
  console.log('openapi-breaking-diff: nothing to compare (contract is new on this branch).');
  process.exit(0);
}

const base = parseYaml(readFileSync(basePath, 'utf8'));
const head = parseYaml(readFileSync(headPath, 'utf8'));

/** Resolve a local `#/a/b/c` $ref against a document root. Leaves external refs untouched. */
function resolveLocalRef(ref, root) {
  if (!ref.startsWith('#/')) return { $ref: ref };
  return ref
    .slice(2)
    .split('/')
    .reduce((node, key) => (node == null ? undefined : node[key]), root);
}

function deref(schema, root) {
  if (schema && typeof schema === 'object' && typeof schema.$ref === 'string') {
    return resolveLocalRef(schema.$ref, root) ?? schema;
  }
  return schema;
}

const findings = [];
function breaking(where, message) {
  findings.push(`[BREAKING] ${where}: ${message}`);
}

// --- 1. Paths and operations -----------------------------------------------------------
const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'];
const basePaths = base.paths ?? {};
const headPaths = head.paths ?? {};

for (const path of Object.keys(basePaths)) {
  if (!(path in headPaths)) {
    breaking(path, 'the whole path was removed');
    continue;
  }
  for (const method of HTTP_METHODS) {
    const baseOp = basePaths[path][method];
    if (!baseOp) continue;
    const headOp = headPaths[path][method];
    if (!headOp) {
      breaking(`${method.toUpperCase()} ${path}`, 'the operation was removed');
      continue;
    }

    if (baseOp.operationId && headOp.operationId && baseOp.operationId !== headOp.operationId) {
      breaking(
        `${method.toUpperCase()} ${path}`,
        `operationId renamed from "${baseOp.operationId}" to "${headOp.operationId}" — generated client method names change`,
      );
    }

    // --- parameters: a newly-required parameter, or one flipped optional -> required ----
    const baseParams = new Map((baseOp.parameters ?? []).map((p) => [`${p.in}:${p.name}`, p]));
    const headParams = new Map((headOp.parameters ?? []).map((p) => [`${p.in}:${p.name}`, p]));
    for (const [key, headParam] of headParams) {
      const baseParam = baseParams.get(key);
      const where = `${method.toUpperCase()} ${path} param ${headParam.in}:${headParam.name}`;
      if (!baseParam) {
        if (headParam.required) breaking(where, 'new parameter is required');
      } else if (headParam.required && !baseParam.required) {
        breaking(where, 'parameter went from optional to required');
      }
    }

    // --- requestBody: absent/optional -> required -----------------------------------
    const baseBodyRequired = Boolean(baseOp.requestBody?.required);
    const headBodyRequired = Boolean(headOp.requestBody?.required);
    if (headBodyRequired && !baseBodyRequired) {
      breaking(`${method.toUpperCase()} ${path}`, 'request body went from optional to required');
    }

    // --- responses: a status code the caller could rely on disappearing ------------
    for (const status of Object.keys(baseOp.responses ?? {})) {
      if (!(status in (headOp.responses ?? {}))) {
        breaking(`${method.toUpperCase()} ${path}`, `response ${status} was removed`);
      }
    }
  }
}

// --- 2. Named component schemas: removed properties, newly-required properties ---------
const baseSchemas = base.components?.schemas ?? {};
const headSchemas = head.components?.schemas ?? {};

for (const name of Object.keys(baseSchemas)) {
  const baseSchema = deref(baseSchemas[name], base);
  const headSchema = deref(headSchemas[name], head);
  if (!headSchema) {
    breaking(`schema ${name}`, 'the schema was removed');
    continue;
  }

  const baseProps = baseSchema.properties ?? {};
  const headProps = headSchema.properties ?? {};
  for (const prop of Object.keys(baseProps)) {
    if (!(prop in headProps)) {
      breaking(`schema ${name}`, `property "${prop}" was removed`);
      continue;
    }
    const baseType = JSON.stringify(baseProps[prop].type);
    const headType = JSON.stringify(headProps[prop].type);
    if (baseType !== headType) {
      breaking(`schema ${name}.${prop}`, `type changed from ${baseType} to ${headType}`);
    }
  }

  const baseRequired = new Set(baseSchema.required ?? []);
  const headRequired = new Set(headSchema.required ?? []);
  for (const prop of headRequired) {
    if (!baseRequired.has(prop)) {
      breaking(`schema ${name}`, `property "${prop}" became required`);
    }
  }
}

// --- Report ------------------------------------------------------------------------------
if (findings.length > 0) {
  console.error(`openapi-breaking-diff: ${findings.length} breaking change(s) found:\n`);
  for (const f of findings) console.error(`  ${f}`);
  console.error(
    '\nIf this is an intentional, agreed break (CLAUDE.md §2 — all three developers signed ' +
      'off), bump `info.version` and record it in PROJECT.md under "Contract changes since ' +
      'last phase boundary" before merging.',
  );
  process.exit(1);
}

console.log('openapi-breaking-diff: no breaking changes.');
