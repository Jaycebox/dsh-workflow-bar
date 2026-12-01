/**
 * User-facing text assembled by the Host half: command output and the
 * follow-up messages that hand work to the agent.
 *
 * Kept in one module so `/workflow`, `/workflow-list`, and `/workflow-add`
 * cannot describe the same library differently.
 *
 * @module dsh-workflow-bar/prompts
 */

/** Workflow metadata block handed to the `workflow` tool. */
export function metaFor(record) {
  return {
    name: record.name,
    description: record.description,
    ...(record.whenToUse ? { whenToUse: record.whenToUse } : {}),
  }
}

/** The `args` object exposed to a saved script as its `args` global. */
export function argsFor(input) {
  return { input: typeof input === 'string' ? input : '' }
}

/** A fence longer than any backtick run inside the script. */
function fenced(script) {
  let longest = 0
  for (const match of script.matchAll(/`+/gu)) longest = Math.max(longest, match[0].length)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}js\n${script}\n${fence}`
}

/** One workflow row in command output. */
function listLine(workflow) {
  const hint = workflow.argsHint ? ` · 输入：${workflow.argsHint}` : ''
  const fallback = workflow.defaultInput ? `（默认：${workflow.defaultInput}）` : ''
  return `- ${workflow.name} — ${workflow.description}${hint}${fallback}`
}

/**
 * Render `/workflow-list` output.
 * @param {{ workflows: object[], broken: { file: string, message: string }[] }} library - library listing.
 * @param {string} query - optional filter already applied by the caller.
 * @returns {string} text for the command result.
 */
export function renderList(library, query) {
  const { workflows, broken } = library
  const lines = []
  if (workflows.length === 0) {
    lines.push(query
      ? `没有名称或描述匹配“${query}”的 workflow。`
      : 'workflow 库还是空的。用 /workflow-add <需求描述> 让 agent 帮你写一个，或在侧边栏 Workflows 面板里手动新建。')
  } else {
    lines.push(query ? `匹配“${query}”的 workflow（${workflows.length} 个）：` : `已注册的 workflow（${workflows.length} 个）：`)
    lines.push(...workflows.map(listLine))
    lines.push('运行方式：/workflow <名称> <输入>')
  }
  if (broken.length > 0) {
    lines.push('', `有 ${broken.length} 个文件无法解析：`)
    lines.push(...broken.map(entry => `- ${entry.file}: ${entry.message}`))
  }
  return lines.join('\n')
}

/**
 * Follow-up that asks the agent to run one saved workflow through the
 * `workflow` tool, using the stored script verbatim.
 * @param {object} record - complete workflow record.
 * @param {string} input - the user's raw input for this run.
 * @returns {string} follow-up message text.
 */
export function buildRunFollowup(record, input) {
  const meta = JSON.stringify(metaFor(record), null, 2)
  const args = JSON.stringify(argsFor(input), null, 2)
  const rules = [
    '要求：',
    '1. 只调用一次 workflow 工具，参数照抄下面的 meta、args 和 script，不要改写脚本，也不要增删 meta 字段。',
    '2. 脚本以 args.input 接收这次的输入，脚本自己负责校验；输入为空时按脚本的报错处理，不要替它编造内容。',
    '3. 工具返回后先给一句结论，再列最多 3 条关键数字或事实（优先取返回值里的 stats 这类字段），最后一句说明产物或下一步；不要原样粘贴 JSON。',
  ]
  if (record.argsHint) rules.push(`4. 这次 <输入> 的含义：${record.argsHint}`)
  return [
    `运行已保存的 workflow「${record.name}」。`,
    rules.join('\n'),
    `meta：\n${meta}`,
    `args：\n${args}`,
    `script：\n${fenced(record.script)}`,
  ].join('\n\n')
}

/**
 * Follow-up that starts the workflow creation flow: the agent designs the
 * script and persists it through the `workflow_library` tool.
 * @param {string} requirements - the user's description of what the workflow should do.
 * @returns {string} follow-up message text.
 */
export function buildCreateFollowup(requirements) {
  return [
    '请为 dsh-workflow-bar 的 workflow 库创建一个新的 workflow。',
    '',
    '【用户需求】',
    requirements,
    '',
    '【步骤】',
    '1. 先调用 workflow_library（action="list"）查看已有名称，避免重名；必要时先问用户 1~2 个真正影响脚本设计的问题。',
    '2. 设计脚本：普通 JavaScript 正文（不是 TypeScript），允许顶层 await，可用 agent()、parallel()、pipeline()、phase()、log()，最后 return 一个 JSON 值。用户输入从 args.input 读取，脚本开头先做 trim 和校验，缺失就抛错。',
    '3. 用 workflow_library（action="save"）保存：name 用小写字母、数字、连字符；description 一句话说明它做什么；whenToUse 说明什么时候该用它；argsHint 说明 <输入> 该填什么；script 是脚本正文。',
    '4. 保存成功后，用一句话告诉用户名称和运行方式：/workflow <名称> <输入>。',
    '',
    '只创建用户要求的这一个 workflow，不要顺手创建别的。',
  ].join('\n')
}
