# dsh-workflow-bar

[English](README.md) | 中文

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）用的 workflow 库：
脚本写一次、按名字跑，左侧边栏一整页管理。

- **`/workflow`** 弹出可搜索的 workflow 列表，选中直接把完整命令填进输入框。
- **`/workflow <名称> <输入>`** 运行已保存的 workflow：脚本、元数据、你的输入一起交给 agent 的 `workflow` 工具。
- **左侧边栏「Workflow 库」** 打开管理页——列出、搜索、新建、编辑、删除、复制运行命令。
- **每次运行结束都会有一句总结**：插件往系统提示词里加了一条常驻规则，而不是指望模型自己想起来汇报。

![Workflow 库管理页与左侧边栏](docs/preview.svg)

## 目录

- [环境要求](#环境要求)
- [安装](#安装)
- [快速上手](#快速上手)
- [命令](#命令)
- [联想弹层](#联想弹层)
- [管理页](#管理页)
- [workflow 存在哪](#workflow-存在哪)
- [给 agent 的工具](#给-agent-的工具)
- [配置](#配置)
- [权限与隐私](#权限与隐私)
- [已知限制](#已知限制)
- [开发](#开发)
- [市场素材](#市场素材)
- [发布到插件市场](#发布到插件市场)
- [License](#license)

## 环境要求

- DSH `0.2.2-rc.1` 及以上；Web 或 Desktop 界面（管理页是浏览器 UI；命令与工具在无界面环境也能用）。
- 运行路径需要一个挂载了 `workflow` 工具的 agent preset：`standard` 和 `cordis` 有，`ptc` 和 `minimal` 没有。

## 安装

**从 npm 安装**（包名 `dsh-workflow-bar`）：

```bash
dsh plugin --profile desktop add dsh-workflow-bar
```

**从 GitHub 安装**：

```bash
dsh plugin --profile desktop add github:Jaycebox/dsh-workflow-bar
```

**从本地目录安装**：`Plugins` → `Add plugin` → 选这个 `package.json` 所在目录。
也可以让 agent 装：

```text
plugin_manager install_bundle target="<本目录的绝对路径>"
```

**预构建 tarball**（免构建授权）：每个 release 都附带打包好的包，所以这样也行：

```bash
dsh plugin --profile desktop add -w "https://github.com/Jaycebox/dsh-workflow-bar/releases/download/v1.0.0/dsh-workflow-bar-1.0.0.tgz"
```

安装会写进 profile，重启后仍在。装完刷新一次窗口，侧边栏那一行和客户端半区才会进入页面的模块图。

## 快速上手

1. 刷新窗口，左侧边栏出现 **Workflow 库**。
2. 输入框敲 `/workflow` 按**回车**，从列表里挑一个（或点面板里的**新建**自己写）。
3. 在补全好的命令后面补上输入再回车。agent 会用保存的脚本调用 `workflow` 工具，并用一段总结回你。

想让 agent 帮你写一个，直接 `/workflow-add 并行检索百度与谷歌并比较重合度`：它会先看库里有什么、再设计脚本，最后通过 `workflow_library` 工具保存。

## 命令

| 命令 | 作用 |
|---|---|
| `/workflow` | 打开 workflow 选择弹层；选中后把输入框补成 `/workflow <名称> ` 并把焦点交回输入框。 |
| `/workflow <名称> <输入>` | 运行已保存的 workflow。没给输入时，若记录里有 `defaultInput` 就用它。 |
| `/workflow-list [查询词]` | 列出整个库；查询词过滤名称与描述。 |
| `/workflow-add <需求描述>` | 进入创建流程：agent 查库、设计脚本、保存。 |

没有弹层的环境（无界面或旧界面）下，裸 `/workflow` 会直接打印已注册的名称，所以这条命令在哪儿都有用。

## 联想弹层

`/workflow` 后按**回车**（或从 `/` 菜单里选中这一行）会弹出一个列表，每行显示名称、描述、输入提示和默认输入。
它是对 Host 命令的客户端**装饰**（`ctx.commandUi.decorate` + `popupSelect`，与 `/model`、`/permission` 同一套外壳），所以命令本身仍保留目录行、参数声明与生命周期日志。

`/workflow` 后按**空格**不会弹层——那会进入参数输入态，这是"声明了输入提示的命令"的既定行为，也是你手打一个列表里没有的名字时的入口。

## 管理页

左侧「Workflow 库」会在主区域打开管理页：

- **列表**带过滤框，每行显示名称与一行描述。
- **详情**显示描述、适用时机、输入提示、默认输入、更新时间、可直接复制的运行命令，以及脚本正文。
- **新建 / 编辑**：名称（小写 slug）、描述、适用时机、输入提示、默认输入、脚本正文。
- **删除**是两段式：第一次点击进入待确认（5 秒后自动取消），第二次才真的删除。删除只允许人来做，agent 工具没有这个动作。
- **返回对话**把主区域切回会话。

## workflow 存在哪

一个 workflow 一个 JSON 文件，放在 `$DSH_HOME/workflows`（默认 `~/.dsh/workflows`），或插件行配置的目录：

```yaml
- id: workflow-bar
  name: dsh-workflow-bar
  config:
    directory: 'D:\workflows'
```

```json
{
  "version": 1,
  "name": "open-bilibili",
  "description": "用现有 Chrome 配置打开一个 bilibili 页面",
  "whenToUse": "想直接打开 bilibili、又不想手输网址时",
  "argsHint": "目标：首页、搜索词、BV 号或完整 URL",
  "defaultInput": "首页",
  "script": "const target = String(args.input || '').trim()\n...",
  "createdAt": "2026-12-02T00:00:00.000Z",
  "updatedAt": "2026-12-02T00:00:00.000Z"
}
```

`script` 就是 `workflow` 工具执行的脚本正文：普通 JavaScript，允许顶层 `await`，可用 `agent()`、`parallel()`、`pipeline()`、`phase()`、`log()`，最后 `return` 一个 JSON 值。你的输入以 `args.input` 传进去。插件不会生成或执行任何代码，这些就是纯数据，可以手改，也可以纳入版本管理。

## 给 agent 的工具

`workflow_library` 挂在 Host 侧，所有 agent 都能用：

| action | 用途 |
|---|---|
| `list` | 创建之前先看已有名称、描述、输入提示与默认输入。 |
| `save` | 保存一个 workflow：`name`、`description`、`script`，可选 `whenToUse`、`argsHint`、`defaultInput`，以及 `overwrite`。 |

同名保存会失败，除非 `overwrite` 为 true。删除刻意只给人做：模型不能清空你的库。

## 配置

| 字段 | 默认 | 含义 |
|---|---|---|
| `directory` | `$DSH_HOME/workflows` | workflow 文件的读写目录。 |
| `summarySection` | `true` | 是否加入"每次 workflow 运行后总结"的常驻提示词段落。 |

## 权限与隐私

- 只读写 workflow 目录内的文件，不碰磁盘上其他东西。
- 没有对外网络请求。workflow 自己会不会联网，取决于它让子代理用了什么工具，那是脚本的事。
- 新增一条本机 HTTP 路由 `POST /workflow-bar/api`，只给管理页用：只接受回环地址（或部署信任的主机）且同源的请求，并且只开放固定几个操作（list / detail / save / remove），不是通往 Host 的通用代理。
- 注册三条 slash 命令、一个模型工具（`workflow_library`）、一个提示词段落，以及侧边栏页面。

## 已知限制

- **插件自己不执行脚本。** workflow 引擎在 agent preset 内部，所以运行路径是 agent 调用 `workflow` 工具；没挂这个工具的 preset 跑不了。
- **运行要花 token**：一轮 agent 对话，加上 workflow 自己起的子代理。翻面板不花 token。
- **面板里没有运行历史。** 运行过程看对话（官方 workflow 运行节点 + 工具结果）。
- **不支持嵌套。** workflow 脚本不能调用另一个已保存的 workflow——DSH 的引擎没有 `workflow()` 钩子。
- **界面文案是中文。** 面板与命令输出用中文并沿用宿主的主题 token；插件页的显示元数据是中英双语的。

## 开发

```bash
npm run check   # 对所有模块做 node --check，再跑客户端冒烟测试
npm run test    # 客户端 bundle 求值测试
```

`test/client-smoke.mjs` 会在桩环境里真正求值浏览器 bundle，断言两处插槽注册和选择器。它存在的理由很具体：`node --check` 抓不到"模板字符串被截断但仍是合法 JS"这类问题——之前 CSS 里一个多余的反引号就通过了语法检查，却在运行时抛错，把整个插件从侧边栏里摘掉了。

目录：

| 路径 | 作用 |
|---|---|
| `lib/index.js` | Host 半区：命令、工具、提示词段落、API 接线 |
| `lib/store.js` | 磁盘上的 workflow 记录 |
| `lib/prompts.js` | 命令输出与 follow-up 文案 |
| `lib/web.js` | 同源 JSON 路由及其信任栅栏 |
| `lib/client.js` | 侧边栏行、管理页、`/workflow` 选择器 |
| `test/client-smoke.mjs` | 浏览器 bundle 求值测试 |
| `scripts/render-assets.py` | 绘制市场图标与面板插图 |

## 市场素材

`assets/icon-256.png` 与 `assets/panel-illustration.png` 由
`scripts/render-assets.py`（Pillow，DSH 运行时自带）生成，`screenshots.json`
把插图声明给市场。插图是**画出来的，不是截屏**——它如实描绘了页面，但不是真实窗口
捕获；以后有真截图直接替换同名文件即可，声明不用改。插件详情页仍用矢量
`docs/preview.svg`，由 DSH 原生渲染。

## 发布到插件市场

1. 推仓库。`package.json` 里的 `repository`、`homepage`、`bugs` 已经指向 `Jaycebox/dsh-workflow-bar`，只有换账号发布时才需要改。
2. **社区市场（awesome-dsh-plugin）**：`dshmarket` 与 Discover 页读的是
   [awesome-dsh-plugin/awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
   由 `data/plugins/*.yml` 生成的 `plugins.json`。投稿方式是 PR 里只加一个文件：
   把 [`market/awesome-dsh-plugin.yml`](market/awesome-dsh-plugin.yml) 复制成
   `data/plugins/Jaycebox__dsh-workflow-bar.yml`。有两条硬规则：仓库创建需满 1 天、
   并带 `dsh-plugin` topic；自定义 `icon:` 必须是 GitHub 图床上的位图（SVG 不收，
   不写则回退到作者头像）。
3. **官方 DSH 市场索引（可选、自托管）**：`npm run index` 会按当前 git remote 与 commit 生成 format-1 索引 `market/index.json`，
   放到任意公开地址（例如本仓库的 raw 链接），再到 Settings → 插件源里添加。

打 release 建议用 SemVer（`v1.0.0`），这样条目里的 `version` 与 `added` 才有意义。

## License

MIT，见 [LICENSE](LICENSE)。
