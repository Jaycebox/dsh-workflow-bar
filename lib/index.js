/**
 * dsh-workflow-bar — Host half.
 *
 * Owns the saved-workflow library and exposes it through three surfaces that
 * all call the same store:
 *   - the human command plane (`/workflow`, `/workflow-list`, `/workflow-add`);
 *   - one model-facing tool (`workflow_library`) so the agent can list and save
 *     workflows during a creation flow;
 *   - a same-origin JSON API the browser panel reads and writes through.
 *
 * Running a saved workflow is delegated to the agent: the workflow engine is
 * composed inside each Agent preset, so this Host row hands the stored script
 * to the agent's `workflow` tool instead of reaching for an isolated service.
 *
 * This module deliberately imports nothing from the Harness: a bundle linked
 * from a workspace directory resolves its imports from that directory, where
 * no `@deepseek-ai/*` packages exist. The two contracts it uses are narrow and
 * stable — the tool-definition object shape, and an identified user message —
 * so both are built locally.
 *
 * @module dsh-workflow-bar
 */

import { randomUUID } from 'node:crypto'
import os from 'node:os'

import { buildCreateFollowup, buildRunFollowup, renderList } from './prompts.js'
import { WorkflowStore, WorkflowStoreError } from './store.js'
import { injectWebRoutes } from './web.js'

export const name = 'workflow-bar'

/** The human command plane and the tool registry this plugin contributes to. */
export const inject = ['commands', 'tools']

/** @typedef {{ directory?: string, summarySection?: boolean }} WorkflowBarConfig */

/**
 * Standing instruction appended after the workflow tool's own guidance.
 *
 * A workflow returns one big JSON value; without a rule the reply either
 * repeats it or says nothing. This makes the closing summary part of every
 * request instead of something each follow-up has to ask for.
 */
const SUMMARY_SECTION = {
  name: 'workflow-bar: run summary',
  // `TOOL_WORKFLOW` is 2600; this sits immediately after it.
  order: 2610,
  text: 'After a workflow tool call returns, end your reply with a short summary of that run: '
    + 'one sentence stating the outcome, then up to three key facts or numbers taken from the returned value. '
    + 'Mention any file or artifact the run produced, or the next step if it failed. '
    + 'Never paste the raw JSON result.',
}

/** Recursively freeze a plain JSON value, matching the messages Harness builds. */
function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze(value[key])
  }
  return value
}

/**
 * Build the identified user message `agent.followup()` receives.
 *
 * Mirrors `createUserMessage` from the Harness message module: a fresh UUID
 * identity, the user role, the content blocks, and a user source, deep-frozen.
 * @param {string} text - the follow-up prompt.
 * @returns {object} an identified user message.
 */
function userMessage(text) {
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  })
}

/** Render the library directory symbolically for user-facing text. */
function displayDirectory(directory) {
  const home = os.homedir()
  if (directory === home) return '~'
  const separator = os.platform() === 'win32' ? '\\' : '/'
  if (directory.startsWith(`${home}${separator}`)) return `~${directory.slice(home.length)}`
  return directory
}

/** One command result with a success outcome. */
function ok(text) {
  return { kind: 'success', text }
}

/** One command result with an error outcome. */
function fail(text) {
  return { kind: 'error', text }
}

/** Message text for any caught value. */
function message(error) {
  return error instanceof Error ? error.message : String(error)
}

/** A workflow summary as the tool reports it. */
function summaryOf(workflow) {
  return {
    name: workflow.name,
    description: workflow.description,
    whenToUse: workflow.whenToUse,
    argsHint: workflow.argsHint,
    defaultInput: workflow.defaultInput,
  }
}

/**
 * Parse `/workflow <name> [input]`.
 * @param {string} rawInput - text after the command name.
 * @returns {{ name: string, input: string } | undefined} the parsed call.
 */
function parseRun(rawInput) {
  const trimmed = rawInput.trim()
  if (trimmed.length === 0) return undefined
  const match = /^([^\s]+)(?:[\s]+([\s\S]*))?$/u.exec(trimmed)
  if (match === null) return undefined
  return { name: match[1], input: (match[2] ?? '').trim() }
}

/**
 * Register the model-facing library tool.
 * @param {any} ctx - registrant context.
 * @param {WorkflowStore} store - the library.
 * @returns {void}
 */
function registerTool(ctx, store) {
  const tool = {
    name: 'workflow_library',
    description:
      'Read and write the user\'s saved workflow library (the Workflow Bar). '
      + 'action="list" returns every saved workflow with its description and input hint; '
      + 'call it before saving so names do not collide. '
      + 'action="save" persists one workflow script the user asked for: supply name (lowercase slug), '
      + 'description (one line), script (a workflow-tool script body: plain JavaScript with top-level await, '
      + 'the agent()/parallel()/pipeline()/phase()/log() hooks, and a final JSON return value), plus optional '
      + 'whenToUse and argsHint. The user\'s run input reaches the script as args.input. '
      + 'Saving an existing name fails unless overwrite is true. Deleting a workflow is user-only.',
    // JSON Schema for the arguments. The model sees exactly this.
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save'],
          description: 'list (read the library) | save (persist one workflow).',
        },
        name: { type: 'string', description: 'save: lowercase slug of letters, digits, "-", or "_".' },
        description: { type: 'string', description: 'save: one sentence describing what the workflow does.' },
        whenToUse: { type: 'string', description: 'save: when a user should reach for this workflow.' },
        argsHint: {
          type: 'string',
          description: 'save: what the user types as <输入>; the script reads it as args.input.',
        },
        defaultInput: {
          type: 'string',
          description: 'save: input used when an invocation supplies none, so picking this workflow can run it immediately.',
        },
        script: { type: 'string', description: 'save: the workflow script body, exactly as it should run.' },
        overwrite: { type: 'boolean', description: 'save: replace an existing workflow with this name.' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          workflows: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: { type: 'string' },
                description: { type: 'string' },
                whenToUse: { type: 'string' },
                argsHint: { type: 'string' },
                defaultInput: { type: 'string' },
              },
            },
          },
          saved: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name: { type: 'string' },
              directory: { type: 'string' },
            },
          },
          text: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
    },
    execute(args) {
      if (typeof args !== 'object' || args === null) {
        throw new Error('workflow_library requires an arguments object with an "action".')
      }
      const directory = displayDirectory(store.directory)
      if (args.action === 'list') {
        const library = store.list()
        const lines = library.workflows.length === 0
          ? [`No saved workflows yet (${directory}).`]
          : [
              `Saved workflows (${library.workflows.length}) in ${directory}:`,
              ...library.workflows.map(workflow => workflow.argsHint
                ? `- ${workflow.name} — ${workflow.description} · input: ${workflow.argsHint}`
                : `- ${workflow.name} — ${workflow.description}`),
            ]
        if (library.broken.length > 0) {
          lines.push(`Unreadable files: ${library.broken.map(entry => entry.file).join(', ')}`)
        }
        return { workflows: library.workflows.map(summaryOf), text: lines.join('\n') }
      }
      if (args.action === 'save') {
        if (typeof args.script !== 'string' || args.script.trim().length === 0) {
          throw new Error('save requires a non-empty "script" string.')
        }
        const record = store.save({
          name: args.name,
          description: args.description,
          whenToUse: args.whenToUse,
          argsHint: args.argsHint,
          defaultInput: args.defaultInput,
          script: args.script,
        }, { overwrite: args.overwrite === true })
        return {
          workflows: [],
          saved: { name: record.name, directory },
          text: `Saved workflow "${record.name}" in ${directory}. Run it with /workflow ${record.name} <input>.`,
        }
      }
      throw new Error(`unknown workflow_library action: ${String(args.action)} (expected "list" or "save")`)
    },
  }
  ctx.effect(() => ctx.tools.register(tool), 'workflow-bar: workflow_library tool')
}

/**
 * Register the human slash commands.
 * @param {any} ctx - registrant context.
 * @param {WorkflowStore} store - the library.
 * @returns {void}
 */
function registerCommands(ctx, store) {
  ctx.effect(() => ctx.commands.register({
    name: 'workflow-list',
    description: '列出已保存的 workflow，可带查询词过滤。',
    input: { hint: '[查询词]' },
    handler: ({ rawInput }) => {
      const query = rawInput.trim()
      const library = store.list()
      const filtered = query.length === 0
        ? library
        : {
            workflows: library.workflows.filter(workflow =>
              workflow.name.includes(query.toLowerCase())
              || workflow.description.toLowerCase().includes(query.toLowerCase())),
            broken: library.broken,
          }
      return ok(renderList(filtered, query))
    },
  }), 'workflow-bar: /workflow-list')

  ctx.effect(() => ctx.commands.register({
    name: 'workflow',
    description: '按名称运行已保存的 workflow，并传入这次输入。',
    input: { hint: '<名称> <输入>' },
    handler: ({ agent, rawInput }) => {
      const call = parseRun(rawInput)
      if (call === undefined) {
        const library = store.list()
        const names = library.workflows.map(workflow => workflow.name)
        const body = names.length === 0
          ? 'workflow 库还是空的。用 /workflow-add <需求描述> 让 agent 帮你写一个。'
          : `已注册：${names.join('、')}\n\n运行方式：/workflow <名称> <输入>`
        return fail(`用法：/workflow <名称> <输入>\n\n${body}`)
      }
      let record
      try {
        record = store.read(call.name)
      } catch (error) {
        if (error instanceof WorkflowStoreError && error.code === 'not-found') {
          const library = store.list()
          const names = library.workflows.map(workflow => workflow.name)
          return fail(names.length === 0
            ? `没有名为“${call.name}”的 workflow，库还是空的。`
            : `没有名为“${call.name}”的 workflow。已有：${names.join('、')}`)
        }
        return fail(message(error))
      }
      // An invocation without input falls back to the record's default, which is
      // what makes a picker choice runnable in one step.
      const input = call.input.length > 0 ? call.input : (record.defaultInput ?? '')
      agent.followup(userMessage(buildRunFollowup(record, input)))
      const usedDefault = call.input.length === 0 && input.length > 0
      const described = input.length === 0
        ? '（无输入）'
        : `，输入：${input}${usedDefault ? '（默认）' : ''}`
      return ok(`已把 workflow「${record.name}」交给 agent 运行${described}。`)
    },
  }), 'workflow-bar: /workflow')

  ctx.effect(() => ctx.commands.register({
    name: 'workflow-add',
    description: '进入 workflow 创建流程：描述你想让 workflow 做什么。',
    input: { hint: '<需求描述>' },
    handler: ({ agent, rawInput }) => {
      const requirements = rawInput.trim()
      if (requirements.length === 0) {
        return fail([
          '用法：/workflow-add <需求描述>',
          '',
          '例：/workflow-add 并行检索百度与谷歌，去重后按重合度输出',
          '',
          '也可以点左侧边栏的 Workflows，在面板里手写脚本。',
        ].join('\n'))
      }
      agent.followup(userMessage(buildCreateFollowup(requirements)))
      return ok(`已把创建需求交给 agent：「${requirements}」。它会先看已有 workflow，再调用 workflow_library 保存。`)
    },
  }), 'workflow-bar: /workflow-add')
}

/**
 * Build the browser API over the same store.
 * @param {WorkflowStore} store - the library.
 * @returns {object} operation table consumed by `injectWebRoutes`.
 */
function createApi(store) {
  const requireName = (params) => {
    const name = typeof params?.name === 'string' ? params.name.trim() : ''
    if (name.length === 0) throw new WorkflowStoreError('invalid-name', 'A workflow name is required.')
    return name
  }
  return {
    list: () => {
      const { workflows, broken } = store.list()
      return { directory: displayDirectory(store.directory), workflows, broken }
    },
    detail: (params) => ({ workflow: store.read(requireName(params)) }),
    save: (params) => ({ workflow: store.save(params, { overwrite: params?.overwrite === true }) }),
    remove: (params) => ({ removed: store.remove(requireName(params)) }),
  }
}

/**
 * Activate the Host half.
 * @param {any} ctx - registrant context.
 * @param {WorkflowBarConfig} [config] - the plugin row's configuration.
 * @returns {void}
 */
export function apply(ctx, config = {}) {
  const store = new WorkflowStore({ directory: config?.directory })
  registerCommands(ctx, store)
  registerTool(ctx, store)
  // The route lives on the web-server context this injection resolves; that
  // child context owns the disposer, so no extra effect wraps it.
  injectWebRoutes(ctx, createApi(store), { logger: ctx.logger })

  // Optional: profiles without a system-prompt registry simply skip the rule.
  // A composition can turn it off with `config.summarySection: false`.
  if (config?.summarySection !== false) {
    ctx.inject(['systemPrompt'], (scope) => {
      scope.effect(
        () => scope.systemPrompt.section(SUMMARY_SECTION),
        'workflow-bar: run summary section',
      )
    })
  }
}
