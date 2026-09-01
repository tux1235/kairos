// Metro in a pnpm workspace. Two things differ from a single-package Expo app:
//
//   * the workspace root is watched, so edits to @kairos/ui and @kairos/core rebuild;
//   * hierarchical module lookup is left ON. pnpm's isolated store gives every package its own
//     node_modules of symlinks, and Metro finds them by walking up. Setting
//     `disableHierarchicalLookup` — the usual advice for Yarn and npm monorepos — breaks
//     resolution of Expo's own transitive modules here.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];

module.exports = config;
