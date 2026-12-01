/**
 * dsh-workflow-bar — browser half.
 *
 * Two registrations over one store-shaped state:
 *   - `sidebar.panellist` adds the "Workflows" row to the left sidebar;
 *   - `main` renders the management page that row selects.
 *
 * The page talks to the Host through the plugin's same-origin JSON API, so the
 * panel, the slash commands, and the agent tool all read and write one library.
 */

window.__ModuleLoader__.load({
  id: 'dsh-workflow-bar',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** Identity shared by the sidebar row and the main-slot page. */
    const PANEL_ID = 'workflow-bar'
    const API_PATH = '/workflow-bar/api'
    const NAME_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/u

    /** One API round trip; resolves the payload or throws a readable Error. */
    async function call(method, params) {
      let response
      try {
        response = await fetch(API_PATH, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ method, params: params ?? {} }),
          cache: 'no-store',
          credentials: 'same-origin',
        })
      } catch (cause) {
        const error = new Error('无法连接 Workflow Bar 宿主服务，宿主可能仍在加载。')
        error.cause = cause
        throw error
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        // A non-JSON body is reported as the HTTP failure below.
      }
      if (!response.ok || !payload || payload.ok === false) {
        const error = new Error(payload?.message || `请求失败（HTTP ${response.status}）`)
        if (payload?.code) error.code = payload.code
        throw error
      }
      return payload
    }

    /** Copy text to the clipboard with a document-exec fallback. */
    async function copyText(text) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // Fall through to the textarea path.
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', 'readonly')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const copied = document.execCommand('copy')
        document.body.removeChild(area)
        return copied
      } catch {
        return false
      }
    }

    const STYLES = `
.wfb-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 13px;
  line-height: 1.5;
}
.wfb-root * { box-sizing: border-box; }
.wfb-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  flex: none;
  flex-wrap: wrap;
}
.wfb-title { font-size: 15px; font-weight: 600; }
.wfb-count { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.wfb-dir {
  margin-left: auto;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11px;
  color: var(--dsw-alias-label-caption);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 40%;
}
.wfb-btn {
  appearance: none;
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  border-radius: 8px;
  padding: 5px 10px;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
}
.wfb-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.wfb-btn:disabled { opacity: 0.45; cursor: default; }
.wfb-btn[data-variant='primary'] {
  background: var(--dsw-alias-button-primary-fill);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground);
}
.wfb-btn[data-variant='primary']:hover { background: var(--dsw-alias-button-primary-hover); }
.wfb-btn[data-variant='danger'] { color: var(--dsw-alias-state-error-primary); }
.wfb-btn[data-variant='danger']:hover { background: var(--dsw-alias-interactive-bg-hover-danger); }
.wfb-body { display: flex; flex: 1; min-height: 0; }
.wfb-list {
  width: min(290px, 36%);
  min-width: 200px;
  flex: none;
  border-right: 0.5px solid var(--dsw-alias-border-l2);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
/* Anchored to the list column so the shared input width rule cannot win by
   order: the field stretches to the column minus its margins, never overflows. */
.wfb-list > .wfb-search { width: auto; min-width: 0; margin: 12px 8px 8px; }
.wfb-rows { flex: 1; overflow: auto; padding: 0 8px 12px; }
.wfb-row {
  display: block;
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.wfb-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.wfb-row[data-selected='true'] { background: var(--dsw-alias-interactive-bg-active); }
.wfb-row-name {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wfb-row-desc {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wfb-detail { flex: 1; overflow: auto; padding: 20px 24px 40px; min-width: 0; }
.wfb-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px 24px;
  color: var(--dsw-alias-label-tertiary);
  text-align: center;
}
.wfb-empty-title { font-size: 14px; color: var(--dsw-alias-label-secondary); }
.wfb-name {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 17px;
  font-weight: 600;
  margin: 0 0 6px;
  overflow-wrap: anywhere;
}
.wfb-desc { color: var(--dsw-alias-label-secondary); margin: 0 0 14px; }
.wfb-meta { color: var(--dsw-alias-label-tertiary); font-size: 12.5px; margin: 0 0 6px; }
.wfb-meta b { color: var(--dsw-alias-label-secondary); font-weight: 500; }
.wfb-section-title {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--dsw-alias-label-caption);
  margin: 20px 0 8px;
}
.wfb-command {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.wfb-command code { flex: 1; min-width: 0; }
.wfb-pre {
  margin: 0;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-markdown-code-block);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 46vh;
  overflow: auto;
}
.wfb-actions { display: flex; gap: 8px; margin-top: 18px; flex-wrap: wrap; }
.wfb-input, .wfb-textarea {
  width: 100%;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  padding: 7px 10px;
}
.wfb-input:focus, .wfb-textarea:focus {
  outline: 2px solid var(--dsw-alias-border-selected);
  outline-offset: 1px;
  border-color: var(--dsw-alias-border-selected);
}
.wfb-input:disabled { opacity: 0.6; }
.wfb-textarea {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  resize: vertical;
  min-height: 260px;
}
.wfb-field { margin-bottom: 14px; }
.wfb-label { display: block; font-size: 12px; color: var(--dsw-alias-label-secondary); margin-bottom: 5px; }
.wfb-hint { font-size: 11.5px; color: var(--dsw-alias-label-caption); margin-top: 4px; }
.wfb-error { font-size: 12px; color: var(--dsw-alias-state-error-primary); margin-bottom: 10px; }
.wfb-notice {
  font-size: 12px;
  padding: 7px 10px;
  border-radius: 8px;
  margin-bottom: 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
}
.wfb-notice[data-tone='error'] {
  color: var(--dsw-alias-state-error-primary);
  border-color: var(--dsw-alias-state-error-primary);
}
.wfb-broken {
  margin-top: 10px;
  font-size: 11.5px;
  color: var(--dsw-alias-state-warn-label);
}
.wfb-form-actions { display: flex; gap: 8px; margin-top: 14px; align-items: center; }
.wfb-grow { flex: 1; }
@media (max-width: 720px) {
  .wfb-body { flex-direction: column; }
  .wfb-list {
    width: auto;
    min-width: 0;
    border-right: none;
    border-bottom: 0.5px solid var(--dsw-alias-border-l2);
    max-height: 40%;
  }
  .wfb-dir { display: none; }
}
`

    /** Install the page stylesheet once per page, removed on plugin disposal. */
    function installStyles() {
      const existing = document.getElementById('dsh-workflow-bar-styles')
      if (existing) return () => {}
      const style = document.createElement('style')
      style.id = 'dsh-workflow-bar-styles'
      style.textContent = STYLES
      document.head.appendChild(style)
      return () => {
        if (style.parentNode) style.parentNode.removeChild(style)
      }
    }

    /** Small shared button that never submits a form by accident. */
    function Button({ variant, onClick, disabled, title, children }) {
      return h('button', {
        type: 'button',
        className: 'wfb-btn',
        'data-variant': variant,
        onClick,
        disabled,
        title,
      }, children)
    }

    /** Labelled form control; `htmlFor` associates the label with its input. */
    function Field({ id, label, hint, children }) {
      return h('div', { className: 'wfb-field' },
        h('label', { className: 'wfb-label', htmlFor: id }, label),
        children,
        hint ? h('div', { className: 'wfb-hint' }, hint) : null)
    }

    /** One blank editable record. */
    const BLANK = { name: '', description: '', whenToUse: '', argsHint: '', defaultInput: '', script: '' }

    /** The management page. */
    function WorkflowPanel(props) {
      const closePanel = props?.close
      const [status, setStatus] = useState('loading')
      const [loadError, setLoadError] = useState('')
      const [library, setLibrary] = useState({ directory: '', workflows: [], broken: [] })
      const [query, setQuery] = useState('')
      const [selected, setSelected] = useState(null)
      const [detail, setDetail] = useState(null)
      const [mode, setMode] = useState('view')
      const [form, setForm] = useState(BLANK)
      const [formError, setFormError] = useState('')
      const [allowOverwrite, setAllowOverwrite] = useState(false)
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState(false)
      const [confirmRemove, setConfirmRemove] = useState(false)
      const noticeTimer = useRef(null)
      const confirmTimer = useRef(null)
      const latestDetail = useRef(0)
      const alive = useRef(true)

      useEffect(() => () => {
        alive.current = false
        if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
        if (confirmTimer.current !== null) clearTimeout(confirmTimer.current)
      }, [])

      /** Arm the two-step delete; it disarms itself so a stale click cannot delete. */
      const armRemove = useCallback((armed) => {
        setConfirmRemove(armed)
        if (confirmTimer.current !== null) clearTimeout(confirmTimer.current)
        confirmTimer.current = null
        if (!armed) return
        confirmTimer.current = setTimeout(() => {
          confirmTimer.current = null
          if (alive.current) setConfirmRemove(false)
        }, 5000)
      }, [])

      const notify = useCallback((text, tone) => {
        if (!alive.current) return
        setNotice({ text, tone: tone ?? 'info' })
        if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
        noticeTimer.current = setTimeout(() => {
          noticeTimer.current = null
          if (alive.current) setNotice(null)
        }, 4000)
      }, [])

      const refresh = useCallback(async (keepSelection) => {
        try {
          const payload = await call('list')
          if (!alive.current) return
          setLibrary({
            directory: payload.directory ?? '',
            workflows: Array.isArray(payload.workflows) ? payload.workflows : [],
            broken: Array.isArray(payload.broken) ? payload.broken : [],
          })
          setStatus('ready')
          setLoadError('')
          if (keepSelection === undefined) return
          const names = (payload.workflows ?? []).map(workflow => workflow.name)
          if (keepSelection && names.includes(keepSelection)) {
            setSelected(keepSelection)
            const request = ++latestDetail.current
            const payloadDetail = await call('detail', { name: keepSelection })
            if (alive.current && latestDetail.current === request) setDetail(payloadDetail.workflow)
          } else {
            setSelected(null)
            setDetail(null)
          }
        } catch (error) {
          if (!alive.current) return
          setStatus('failed')
          setLoadError(error.message)
          notify(error.message, 'error')
        }
      }, [notify])

      useEffect(() => {
        refresh(undefined)
      }, [refresh])

      // A workflow saved from another surface (the agent tool, /workflow-add)
      // reaches this already-mounted page when the window regains focus.
      useEffect(() => {
        const onVisible = () => {
          if (document.visibilityState === 'visible') refresh(selected)
        }
        window.addEventListener('focus', onVisible)
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          window.removeEventListener('focus', onVisible)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [refresh, selected])

      /** Whether the open form holds anything worth keeping. */
      const formDirty = useCallback(() => mode !== 'view'
        && (form.name.trim() !== '' || form.description.trim() !== '' || form.script.trim() !== ''), [form, mode])

      const openDetail = useCallback(async (name) => {
        if (formDirty() && !window.confirm('放弃未保存的内容？')) return
        setSelected(name)
        setMode('view')
        setAllowOverwrite(false)
        armRemove(false)
        setDetail(null)
        const request = ++latestDetail.current
        try {
          const payload = await call('detail', { name })
          if (alive.current && latestDetail.current === request) setDetail(payload.workflow)
        } catch (error) {
          if (alive.current && latestDetail.current === request) notify(error.message, 'error')
        }
      }, [armRemove, formDirty, notify])

      const startCreate = useCallback(() => {
        if (formDirty() && !window.confirm('放弃未保存的内容？')) return
        setMode('create')
        setForm(BLANK)
        setFormError('')
        setAllowOverwrite(false)
        setSelected(null)
        setDetail(null)
        armRemove(false)
      }, [armRemove, formDirty])

      const startEdit = useCallback(() => {
        if (!detail) return
        setMode('edit')
        setForm({
          name: detail.name,
          description: detail.description,
          whenToUse: detail.whenToUse ?? '',
          argsHint: detail.argsHint ?? '',
          defaultInput: detail.defaultInput ?? '',
          script: detail.script,
        })
        setFormError('')
        setAllowOverwrite(false)
        armRemove(false)
      }, [armRemove, detail])

      const submit = useCallback(async () => {
        const name = form.name.trim()
        if (!NAME_PATTERN.test(name)) {
          setFormError('名称必须是以字母开头的小写 slug（字母、数字、- 或 _，最多 64 字符）。')
          return
        }
        if (form.description.trim().length === 0) {
          setFormError('描述不能为空。')
          return
        }
        if (form.script.trim().length === 0) {
          setFormError('脚本不能为空。')
          return
        }
        setBusy(true)
        setFormError('')
        const overwrite = mode === 'edit' || allowOverwrite
        try {
          await call('save', {
            name,
            description: form.description,
            whenToUse: form.whenToUse,
            argsHint: form.argsHint,
            defaultInput: form.defaultInput,
            script: form.script,
            overwrite,
          })
          setMode('view')
          setAllowOverwrite(false)
          await refresh(name)
          notify(mode === 'edit' || allowOverwrite ? `已更新「${name}」。` : `已保存「${name}」。`)
        } catch (error) {
          if (!alive.current) return
          if (error.code === 'exists') {
            setAllowOverwrite(true)
            setFormError(`名称「${name}」已被占用。改用另一个名称，或点“覆盖保存”替换它。`)
          } else {
            setFormError(error.message)
          }
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [allowOverwrite, form, mode, notify, refresh])

      const remove = useCallback(async () => {
        if (!detail) return
        if (!confirmRemove) {
          armRemove(true)
          return
        }
        setBusy(true)
        try {
          await call('remove', { name: detail.name })
          notify(`已删除「${detail.name}」。`)
          setMode('view')
          setDetail(null)
          setSelected(null)
          armRemove(false)
          await refresh(null)
        } catch (error) {
          if (alive.current) notify(error.message, 'error')
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [armRemove, confirmRemove, detail, notify, refresh])

      const copyCommand = useCallback(async () => {
        if (!detail) return
        const text = `/workflow ${detail.name} `
        const copied = await copyText(text)
        notify(copied ? `已复制运行命令：${text.trim()}` : `复制失败，请手动输入：${text.trim()}`, copied ? 'info' : 'error')
      }, [detail, notify])

      const visible = useMemo(() => {
        const needle = query.trim().toLowerCase()
        if (needle.length === 0) return library.workflows
        return library.workflows.filter(workflow =>
          workflow.name.includes(needle) || workflow.description.toLowerCase().includes(needle))
      }, [library.workflows, query])

      return h('div', { className: 'wfb-root' },
        h('header', { className: 'wfb-header' },
          h('span', { className: 'wfb-title' }, 'Workflow 库'),
          h('span', { className: 'wfb-count' }, status === 'ready' ? `${library.workflows.length} 个` : ''),
          status === 'ready' && library.directory
            ? h('span', { className: 'wfb-dir', title: 'workflow 文件所在目录' }, library.directory)
            : null,
          h('span', { className: 'wfb-grow' }),
          h(Button, { onClick: () => refresh(selected), disabled: busy }, '刷新'),
          h(Button, { variant: 'primary', onClick: startCreate, disabled: busy }, '新建'),
          closePanel
            ? h(Button, { onClick: closePanel }, '返回对话')
            : null),

        h('div', { className: 'wfb-body' },
          h('div', { className: 'wfb-list' },
            h('input', {
              className: 'wfb-input wfb-search',
              type: 'search',
              value: query,
              placeholder: '过滤名称或描述',
              'aria-label': '过滤 workflow',
              onChange: event => setQuery(event.target.value),
            }),
            h('div', { className: 'wfb-rows' },
              status === 'loading' && library.workflows.length === 0
                ? h('div', { className: 'wfb-meta' }, '加载中…')
                : null,
              status === 'ready' && visible.length === 0
                ? h('div', { className: 'wfb-meta' },
                    query ? '没有匹配的 workflow。' : '还没有 workflow，点右上角“新建”。')
                : null,
              visible.map(workflow => h('button', {
                key: workflow.name,
                type: 'button',
                className: 'wfb-row',
                'data-selected': selected === workflow.name ? 'true' : 'false',
                'aria-current': selected === workflow.name ? 'true' : undefined,
                onClick: () => openDetail(workflow.name),
              },
                h('div', { className: 'wfb-row-name' }, workflow.name),
                h('div', { className: 'wfb-row-desc' }, workflow.description || '（无描述）'))),
              library.broken.length > 0
                ? h('div', { className: 'wfb-broken' },
                    `${library.broken.length} 个文件无法解析：${library.broken.map(entry => entry.file).join('、')}`)
                : null)),

          h('section', { className: 'wfb-detail' },
            notice
              ? h('div', {
                  className: 'wfb-notice',
                  'data-tone': notice.tone,
                  'aria-live': 'polite',
                }, notice.text)
              : null,

            mode === 'view' && detail
              ? h('div', null,
                  h('h2', { className: 'wfb-name' }, detail.name),
                  h('p', { className: 'wfb-desc' }, detail.description),
                  detail.whenToUse
                    ? h('p', { className: 'wfb-meta' }, h('b', null, '适用时机：'), detail.whenToUse)
                    : null,
                  h('p', { className: 'wfb-meta' },
                    h('b', null, '输入：'),
                    detail.argsHint || '直接写在 /workflow 名称之后，脚本以 args.input 读取。'),
                  detail.defaultInput
                    ? h('p', { className: 'wfb-meta' }, h('b', null, '默认输入：'), detail.defaultInput)
                    : null,
                  h('p', { className: 'wfb-meta' },
                    h('b', null, '更新时间：'),
                    detail.updatedAt ? new Date(detail.updatedAt).toLocaleString() : '—'),
                  h('div', { className: 'wfb-section-title' }, '运行'),
                  h('div', { className: 'wfb-command' },
                    h('code', null, `/workflow ${detail.name} <输入>`),
                    h(Button, { onClick: copyCommand }, '复制')),
                  h('div', { className: 'wfb-hint' }, '复制后在输入框补上输入再回车；运行会新建一轮对话，由 agent 调用 workflow 工具。'),
                  h('div', { className: 'wfb-section-title' }, '脚本'),
                  h('pre', { className: 'wfb-pre' }, detail.script),
                  h('div', { className: 'wfb-actions' },
                    h(Button, { variant: 'primary', onClick: startEdit, disabled: busy }, '编辑'),
                    h(Button, {
                      variant: 'danger',
                      onClick: remove,
                      disabled: busy,
                      title: confirmRemove ? '再次点击确认删除' : '删除这个 workflow',
                    }, confirmRemove ? '确认删除？' : '删除'),
                    confirmRemove
                      ? h(Button, { onClick: () => armRemove(false), disabled: busy }, '取消')
                      : null))
              : null,

            mode === 'view' && !detail && status !== 'failed'
              ? (selected
                  ? h('div', { className: 'wfb-empty' }, h('div', { className: 'wfb-empty-title' }, '加载中…'))
                  : h('div', { className: 'wfb-empty' },
                      h('div', { className: 'wfb-empty-title' }, library.workflows.length === 0 ? '还没有 workflow' : '选择一个 workflow'),
                      h('div', null, library.workflows.length === 0
                        ? '在这里手写脚本，或者在输入框用 /workflow-add <需求描述> 让 agent 帮你写。'
                        : '点左侧列表查看脚本、运行方式和编辑入口。')))
              : null,

            status === 'failed' && !detail
              ? h('div', { className: 'wfb-empty' },
                  h('div', { className: 'wfb-empty-title' }, '读取 workflow 库失败'),
                  h('div', null, loadError || '宿主服务可能还在加载；重试一次，仍失败时看插件日志。'),
                  h(Button, { onClick: () => refresh(selected), disabled: busy }, '重试'))
              : null,

            mode === 'create' || mode === 'edit'
              ? h('div', null,
                  h('h2', { className: 'wfb-name' }, mode === 'edit' ? `编辑 ${form.name}` : '新建 workflow'),
                  formError ? h('div', { className: 'wfb-error', role: 'alert' }, formError) : null,
                  h(Field, {
                    id: 'wfb-field-name',
                    label: '名称（slug）',
                    hint: '保存在 workflow 库里作为文件名，例如 parallel-search。',
                  }, h('input', {
                    id: 'wfb-field-name',
                    className: 'wfb-input',
                    value: form.name,
                    disabled: mode === 'edit',
                    placeholder: 'parallel-search',
                    onChange: event => setForm({ ...form, name: event.target.value }),
                  })),
                  h(Field, {
                    id: 'wfb-field-description',
                    label: '描述',
                    hint: '一句话说明这个 workflow 做什么。',
                  },
                    h('input', {
                      id: 'wfb-field-description',
                      className: 'wfb-input',
                      value: form.description,
                      onChange: event => setForm({ ...form, description: event.target.value }),
                    })),
                  h(Field, {
                    id: 'wfb-field-when',
                    label: '适用时机（可选）',
                    hint: '写进 workflow 工具的 meta.whenToUse。',
                  },
                    h('input', {
                      id: 'wfb-field-when',
                      className: 'wfb-input',
                      value: form.whenToUse,
                      onChange: event => setForm({ ...form, whenToUse: event.target.value }),
                    })),
                  h(Field, {
                    id: 'wfb-field-args',
                    label: '输入提示（可选）',
                    hint: '告诉使用者 /workflow 名称 后面该填什么；脚本从 args.input 读取。',
                  }, h('input', {
                    id: 'wfb-field-args',
                    className: 'wfb-input',
                    value: form.argsHint,
                    onChange: event => setForm({ ...form, argsHint: event.target.value }),
                  })),
                  h(Field, {
                    id: 'wfb-field-default',
                    label: '默认输入（可选）',
                    hint: '留空运行时用它。例如填「首页」，从 /workflow 选中后直接回车就能打开首页。',
                  }, h('input', {
                    id: 'wfb-field-default',
                    className: 'wfb-input',
                    value: form.defaultInput,
                    onChange: event => setForm({ ...form, defaultInput: event.target.value }),
                  })),
                  h(Field, {
                    id: 'wfb-field-script',
                    label: '脚本',
                    hint: 'workflow 工具的脚本正文：普通 JavaScript，允许顶层 await，可用 agent()、parallel()、pipeline()、phase()、log()，最后 return 一个 JSON 值。',
                  }, h('textarea', {
                    id: 'wfb-field-script',
                    className: 'wfb-textarea',
                    value: form.script,
                    spellCheck: false,
                    placeholder: 'const input = String((args && args.input) || "").trim()\nif (!input) throw new Error("args.input 必填")\n\nconst result = await parallel([\n  () => agent("...")\n])\nreturn { input, result }',
                    onChange: event => setForm({ ...form, script: event.target.value }),
                  })),
                  h('div', { className: 'wfb-form-actions' },
                    h(Button, { variant: 'primary', onClick: submit, disabled: busy },
                      busy ? '保存中…' : allowOverwrite ? '覆盖保存' : '保存'),
                    h(Button, {
                      onClick: () => {
                        setMode('view')
                        setFormError('')
                        setAllowOverwrite(false)
                      },
                      disabled: busy,
                    }, '取消')))
              : null)))
    }

    /** Sidebar row glyph: three phase nodes joined by a rail. */
    function WorkflowIcon(props) {
      const size = props?.size ?? 18
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        style: { display: 'block' },
      },
      h('path', { d: 'M5 6h6M5 12h14M5 18h6' }),
      h('circle', { cx: '19', cy: '6', r: '2.1' }),
      h('circle', { cx: '19', cy: '18', r: '2.1' }),
      h('circle', { cx: '5', cy: '12', r: '2.1' }))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // Each registration stands alone: a slot that is not declared yet (or an
        // option it rejects) must not take the other surface down with it.
        const attempt = (label, run) => {
          try {
            return run()
          } catch (error) {
            console.error(`[workflow-bar] ${label} registration failed:`, error)
            return undefined
          }
        }

        /** Return the main column to the Conversation. */
        const closePanel = () => {
          try {
            ctx.get('layout')?.selectPanel?.(null)
          } catch (error) {
            console.warn('[workflow-bar] selectPanel(null) failed:', error)
          }
        }

        attempt('styles', () => ctx.effect(() => installStyles(), 'workflow-bar: styles'))

        // `/workflow` bare invocation lists the saved library instead of asking
        // the user to remember names. A decoration keeps the Host command's
        // catalog row, argument claim, and logging; it only replaces the bare
        // pick. Choosing a row fills the composer with `/workflow <name> ` and
        // returns focus there, so the user adds input and presses Enter.
        attempt('workflow picker', () => ctx.inject(
          ['commandUi', 'sessions', 'conversation'],
          scope => scope.effect(() => scope.commandUi.decorate({
            name: 'workflow',
            available: () => true,
            ui: {
              kind: 'popupSelect',
              searchMode: 'substring',
              searchLabels: () => ({
                placeholder: '搜索 workflow',
                empty: '还没有 workflow。用 /workflow-add <需求描述> 创建，或在 Workflow 库面板里新建。',
                noResults: '没有匹配的 workflow。',
              }),
              async options() {
                const payload = await call('list')
                return (payload.workflows ?? []).map(workflow => ({
                  id: workflow.name,
                  label: workflow.name,
                  detail: [
                    workflow.description,
                    workflow.argsHint ? `输入：${workflow.argsHint}` : '',
                    workflow.defaultInput ? `默认：${workflow.defaultInput}` : '',
                  ].filter(Boolean).join(' · '),
                }))
              },
              onSelect(option, session) {
                const actx = scope.sessions.scope(session.sessionId)
                if (actx === undefined) throw new Error('这个会话还没被保留，先在输入框里重新试一次。')
                const input = scope.conversation.input.for(actx)
                input.setDraft(`/workflow ${option.id} `)
                input.focus()
              },
            },
          }), 'workflow-bar: /workflow picker'),
        ))

        attempt('main panel', () => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          inject: () => ({ close: closePanel }),
        }, WorkflowPanel)))
        attempt('sidebar row', () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 42,
          label: 'Workflow 库',
        }, WorkflowIcon)))
      },
    }
  },
})
