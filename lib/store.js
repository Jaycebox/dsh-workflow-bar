/**
 * Durable workflow library on disk.
 *
 * One JSON file per workflow under `$DSH_HOME/workflows` (default
 * `~/.dsh/workflows`), so the library survives restarts, is readable in any
 * Session, and can be hand-edited or version-controlled without this plugin.
 *
 * The record is deliberately plain data: the Host half, the agent tool, and the
 * browser panel all go through this module, so the three callers cannot drift.
 *
 * @module dsh-workflow-bar/store
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Lowercase slug accepted as a workflow name and as its file stem. */
export const NAME_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/u

/** Record format version written by this release. */
export const RECORD_VERSION = 1

const MAX_DESCRIPTION_CHARS = 2000
const MAX_HINT_CHARS = 2000
const MAX_DEFAULT_INPUT_CHARS = 500
const MAX_SCRIPT_BYTES = 256 * 1024

/** Typed library failure the commands, the tool, and the panel can render. */
export class WorkflowStoreError extends Error {
  /**
   * @param {string} code - stable machine code (`invalid-name`, `invalid-record`, `exists`, `not-found`, `io`).
   * @param {string} message - user-facing explanation.
   */
  constructor(code, message) {
    super(message)
    this.name = 'WorkflowStoreError'
    this.code = code
  }
}

/**
 * Resolve the library directory.
 *
 * Precedence: an explicit configured directory, this plugin's own override
 * variable, `$DSH_HOME`, then the operating-system home joined with `.dsh`.
 * @param {string | undefined} configured - the plugin row's `directory` config value.
 * @returns {string} absolute library directory (not created here).
 */
export function resolveLibraryDir(configured) {
  const explicit = typeof configured === 'string' ? configured.trim() : ''
  if (explicit.length > 0) return path.resolve(explicit)
  const override = process.env.DSH_WORKFLOW_BAR_DIR?.trim()
  if (override) return path.resolve(override)
  const home = process.env.DSH_HOME?.trim()
  const root = home && home.length > 0 ? path.resolve(home) : path.join(os.homedir(), '.dsh')
  return path.join(root, 'workflows')
}

/**
 * Reject a name that cannot be a workflow slug.
 * @param {unknown} value - candidate name.
 * @returns {string} the trimmed name.
 */
function assertName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!NAME_PATTERN.test(name)) {
    throw new WorkflowStoreError(
      'invalid-name',
      'Workflow name must be a lowercase slug of letters, digits, "-", or "_" (max 64 characters, starting with a letter).',
    )
  }
  return name
}

/** Trim a possibly-absent optional text field into a bounded string. */
function text(value, limit) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, limit)
}

/**
 * Validate and canonicalize one workflow record.
 * @param {unknown} input - untrusted record fields.
 * @param {{ previous?: Record<string, unknown>, stampUpdatedAt?: boolean }} options - the stored
 *   record this one replaces, and whether this call is a write (only a write re-stamps `updatedAt`).
 * @returns {object} canonical record ready to persist.
 */
export function normalizeRecord(input, options = {}) {
  if (typeof input !== 'object' || input === null) {
    throw new WorkflowStoreError('invalid-record', 'Workflow record must be an object.')
  }
  const raw = /** @type {Record<string, unknown>} */ (input)
  const name = assertName(raw.name)
  const script = typeof raw.script === 'string' ? raw.script.trim() : ''
  if (script.length === 0) {
    throw new WorkflowStoreError('invalid-record', 'Workflow script must not be empty.')
  }
  if (Buffer.byteLength(script, 'utf8') > MAX_SCRIPT_BYTES) {
    throw new WorkflowStoreError('invalid-record', `Workflow script exceeds ${MAX_SCRIPT_BYTES} bytes.`)
  }
  const description = text(raw.description, MAX_DESCRIPTION_CHARS)
  if (description.length === 0) {
    throw new WorkflowStoreError('invalid-record', 'Workflow description must not be empty.')
  }
  const now = new Date().toISOString()
  const previousCreatedAt = typeof options.previous?.createdAt === 'string' ? options.previous.createdAt : undefined
  const previousUpdatedAt = typeof options.previous?.updatedAt === 'string' ? options.previous.updatedAt : undefined
  const createdAt = previousCreatedAt ?? now
  return {
    version: RECORD_VERSION,
    name,
    description,
    whenToUse: text(raw.whenToUse, MAX_HINT_CHARS),
    argsHint: text(raw.argsHint, MAX_HINT_CHARS),
    // Used only when an invocation carries no input, so a picker choice can run
    // without a second typing step.
    defaultInput: text(raw.defaultInput, MAX_DEFAULT_INPUT_CHARS),
    script,
    createdAt,
    // Only a write stamps a new time. Reading must not, or every listing would
    // report "updated just now" and the panel's 更新时间 would be meaningless.
    updatedAt: options.stampUpdatedAt === true ? now : previousUpdatedAt ?? createdAt,
  }
}

/** File stem for one validated workflow name. */
function fileName(name) {
  return `${name}.json`
}

/** The workflow library directory and its operations. */
export class WorkflowStore {
  /** @param {{ directory?: string }} [options] - configured directory override. */
  constructor(options = {}) {
    this.directory = resolveLibraryDir(options.directory)
  }

  /** Create the directory on first write. */
  #ensureDir() {
    try {
      fs.mkdirSync(this.directory, { recursive: true })
    } catch (error) {
      throw new WorkflowStoreError('io', `Cannot create ${this.directory}: ${message(error)}`)
    }
  }

  /** @param {string} name - candidate name. @returns {string} absolute file path. */
  #filePath(name) {
    if (!NAME_PATTERN.test(name)) {
      throw new WorkflowStoreError('invalid-name', `Unknown workflow "${name}".`)
    }
    return path.join(this.directory, fileName(name))
  }

  /**
   * Summaries of every readable workflow, sorted by name.
   * Broken files are reported instead of failing the whole library.
   * @returns {{ workflows: object[], broken: { file: string, message: string }[] }}
   */
  list() {
    /** @type {object[]} */
    const workflows = []
    /** @type {{ file: string, message: string }[]} */
    const broken = []
    let entries = []
    try {
      entries = fs.readdirSync(this.directory, { withFileTypes: true })
    } catch (error) {
      if (error && error.code === 'ENOENT') return { workflows, broken }
      throw new WorkflowStoreError('io', `Cannot read ${this.directory}: ${message(error)}`)
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue
      try {
        const record = JSON.parse(fs.readFileSync(path.join(this.directory, entry.name), 'utf8'))
        const normalized = normalizeRecord(record, { previous: record })
        workflows.push({
          name: normalized.name,
          description: normalized.description,
          whenToUse: normalized.whenToUse,
          argsHint: normalized.argsHint,
          defaultInput: normalized.defaultInput,
          bytes: Buffer.byteLength(normalized.script, 'utf8'),
          updatedAt: normalized.updatedAt,
        })
      } catch (error) {
        broken.push({ file: entry.name, message: message(error) })
      }
    }
    workflows.sort((left, right) => left.name.localeCompare(right.name))
    return { workflows, broken }
  }

  /**
   * Read one complete record.
   * @param {string} name - workflow name.
   * @returns {object} canonical record.
   */
  read(name) {
    const file = this.#filePath(name)
    let raw
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        throw new WorkflowStoreError('not-found', `No workflow named "${name}".`)
      }
      throw new WorkflowStoreError('io', `Cannot read ${file}: ${message(error)}`)
    }
    return normalizeRecord(raw, { previous: raw })
  }

  /**
   * Persist one workflow.
   * @param {unknown} input - untrusted record fields.
   * @param {{ overwrite?: boolean }} [options] - whether an existing record may be replaced.
   * @returns {object} the stored record.
   */
  save(input, options = {}) {
    const name = assertName(/** @type {any} */ (input)?.name)
    const file = path.join(this.directory, fileName(name))
    let previous
    try {
      previous = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      if (!error || error.code !== 'ENOENT') previous = undefined
    }
    if (previous !== undefined && options.overwrite !== true) {
      throw new WorkflowStoreError('exists', `Workflow "${name}" already exists. Pass overwrite to replace it.`)
    }
    const record = normalizeRecord(input, { previous, stampUpdatedAt: true })
    this.#ensureDir()
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
    try {
      fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
      fs.rmSync(file, { force: true })
      fs.renameSync(temporary, file)
    } catch (error) {
      try {
        fs.rmSync(temporary, { force: true })
      } catch {
        // The temporary file is best-effort cleanup; the write error is the report.
      }
      throw new WorkflowStoreError('io', `Cannot write ${file}: ${message(error)}`)
    }
    return record
  }

  /**
   * Remove one workflow.
   * @param {string} name - workflow name.
   * @returns {{ name: string }} the removed name.
   */
  remove(name) {
    const file = this.#filePath(name)
    try {
      fs.rmSync(file)
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        throw new WorkflowStoreError('not-found', `No workflow named "${name}".`)
      }
      throw new WorkflowStoreError('io', `Cannot remove ${file}: ${message(error)}`)
    }
    return { name }
  }
}

/** Human-readable error text for a caught value. */
function message(error) {
  return error instanceof Error ? error.message : String(error)
}
