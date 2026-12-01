#!/usr/bin/env node
/**
 * Generate a format-1 DSH plugin market index for this plugin.
 *
 * The index is self-hosted: commit `market/index.json`, serve it from any public
 * URL (a repository raw link works), then add that URL under Settings → plugin
 * sources. `version` and the pinned `commit` are read from this checkout, so run
 * it again for every release.
 *
 *   npm run index
 *   node scripts/make-index.mjs --repo https://github.com/<owner>/<repo>
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

/** Run one git command in the package root. */
function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
}

/** Normalize a clone URL to its https web form without a trailing `.git`. */
function webUrl(value) {
  return String(value)
    .replace(/^git\+/, '')
    .replace(/^git@([^:]+):/, 'https://$1/')
    .replace(/\.git$/, '')
}

const flag = process.argv.indexOf('--repo')
const remote = flag > 0 ? process.argv[flag + 1] : git('remote', 'get-url', 'origin')
if (!remote) {
  console.error('No git remote. Add one (`git remote add origin <url>`) or pass --repo <url>.')
  process.exit(1)
}
const repository = webUrl(remote)
const commit = git('rev-parse', 'HEAD')

const index = {
  format: 1,
  title: { en: 'Workflow bar', zh: 'Workflow 库' },
  description: {
    en: 'A self-hosted index for dsh-workflow-bar: a saved-workflow library with /workflow, a sidebar page, and an agent tool.',
    zh: 'dsh-workflow-bar 的自托管索引：带 /workflow、侧边栏管理页与 agent 工具的 workflow 库。',
  },
  metadata: {
    categories: {
      workflow: { title: { en: 'Workflow & automation', zh: '工作流与自动化' } },
    },
    labels: {},
    sortKeys: {},
  },
  plugins: [
    {
      name: pkg.name,
      title: { en: 'Workflow bar', zh: 'Workflow 库' },
      description: {
        en: 'Save workflow scripts once and run them by name; manage the library from a left-sidebar page.',
        zh: '脚本存一次、按名字就能跑；左侧边栏一整页管理。',
      },
      icon: `${repository}/raw/main/icon.svg`,
      ...(pkg.author ? { author: pkg.author } : {}),
      ...(pkg.homepage ? { homepage: pkg.homepage } : {}),
      repository: { url: repository },
      metadata: {
        category: 'workflow',
        keywords: pkg.keywords ?? [],
        labels: [],
        sortKeys: {},
      },
      versions: [
        {
          version: pkg.version,
          // The format wants Unix seconds, not milliseconds.
          publishTimestamp: Math.floor(Date.now() / 1000),
          source: { type: 'git', url: `${repository}.git`, commit },
          ...(pkg.engines?.dsh ? { engines: { dsh: pkg.engines.dsh } } : { engines: {} }),
        },
      ],
    },
  ],
}

const target = path.join(root, 'market', 'index.json')
fs.mkdirSync(path.dirname(target), { recursive: true })
fs.writeFileSync(target, `${JSON.stringify(index, null, 2)}\n`, 'utf8')
console.log(`wrote ${path.relative(root, target)} for ${pkg.name}@${pkg.version} (${commit.slice(0, 7)})`)
console.log(`repository: ${repository}`)
