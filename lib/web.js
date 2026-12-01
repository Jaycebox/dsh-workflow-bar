/**
 * Same-origin JSON API between the browser half and the Host half.
 *
 * One POST route, `/workflow-bar/api`, with a method whitelist so the browser
 * can never reflect an arbitrary call into the Host. Every request passes a
 * trust fence: loopback or trusted host, not cross-site, and an Origin that
 * matches the Host header.
 *
 * @module dsh-workflow-bar/web
 */

/** Browser-callable operations: method name to implementation. */
const METHODS = new Map([
  ['list', (api, params) => api.list(params)],
  ['detail', (api, params) => api.detail(params)],
  ['save', (api, params) => api.save(params)],
  ['remove', (api, params) => api.remove(params)],
])

/** Read one header as a single string. */
function header(headers, name) {
  const value = headers?.[name]
  return Array.isArray(value) ? value[0] : value
}

/** Parse an `authority[:port]` value into its parts. */
function parseAuthority(host) {
  if (typeof host !== 'string' || host === '') return undefined
  try {
    const url = new URL(`http://${host}`)
    return url.hostname ? { hostname: url.hostname, host: url.host } : undefined
  } catch {
    return undefined
  }
}

/** Whether a hostname names this machine's loopback interface. */
function isLoopbackHostname(hostname) {
  const name = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
  return name === 'localhost'
    || name === '127.0.0.1'
    || name === '::1'
    || name === '0:0:0:0:0:0:0:1'
    || name.endsWith('.localhost')
}

/** Whether the authority matches one of the deployment's trusted hosts. */
function isTrustedAuthority(url, trustedHosts) {
  for (const raw of trustedHosts ?? []) {
    if (typeof raw !== 'string') continue
    const authority = parseAuthority(raw)
    if (authority && authority.host === url.host) return true
  }
  return false
}

/**
 * Whether a request may reach the API: loopback or trusted Host, not
 * cross-site, and same-origin when the browser sends an Origin.
 * @param {import('node:http').IncomingMessage} request - incoming request.
 * @param {readonly string[]} trustedHosts - deployment-accepted authorities.
 * @returns {boolean} whether the request is trusted.
 */
export function isTrustedWebRequest(request, trustedHosts = []) {
  const host = header(request.headers, 'host')
  if (!host) return false
  const hostUrl = parseAuthority(host)
  if (!hostUrl) return false
  if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts)) return false
  if (header(request.headers, 'sec-fetch-site') === 'cross-site') return false
  const origin = header(request.headers, 'origin')
  if (origin === undefined) return true
  try {
    return new URL(origin).host === hostUrl.host
  } catch {
    return false
  }
}

/** Write one JSON response with no-store and nosniff. */
function writeJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** Read and parse a bounded JSON body. */
async function readJsonBody(req) {
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 1024 * 1024) throw new Error('Request body exceeds 1 MiB.')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('Request body is not valid JSON.')
  }
}

/** One refused or failed request as a JSON body. */
function errorPayload(error) {
  return {
    ok: false,
    code: typeof error?.code === 'string' ? error.code : 'error',
    message: error instanceof Error ? error.message : String(error),
  }
}

/** Mount the route on one web server context. */
function mount(wctx, api, { logger, trustedHosts = [] } = {}) {
  return wctx.webServer.register({
    kind: 'prefix',
    path: '/workflow-bar/api',
    handler: async (req, res) => {
      if (!isTrustedWebRequest(req, trustedHosts)) {
        writeJson(res, 403, { ok: false, code: 'forbidden', message: 'forbidden' })
        return
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'POST' })
        res.end()
        return
      }
      let method = ''
      try {
        const body = await readJsonBody(req)
        method = typeof body?.method === 'string' ? body.method : ''
        const dispatch = METHODS.get(method)
        if (!dispatch) {
          writeJson(res, 400, { ok: false, code: 'unknown-method', message: `Unknown method "${method}".` })
          return
        }
        writeJson(res, 200, { ok: true, ...(await dispatch(api, body?.params ?? {})) })
      } catch (error) {
        logger?.warn?.(`workflow-bar api ${method} failed: ${error instanceof Error ? error.message : String(error)}`)
        const status = error?.code === 'not-found' ? 404 : 400
        writeJson(res, status, errorPayload(error))
      }
    },
  })
}

/**
 * Mount the API once a web server exists in the composition.
 *
 * Accepts either service name a deployment may supply (`webStartup` on the
 * Web/Desktop bundles, `webRuntime` on older ones); whichever resolves first
 * owns the route until it goes away.
 * @param {any} ctx - registrant context.
 * @param {object} api - operation implementations.
 * @param {{ logger?: any }} [options] - diagnostics.
 * @returns {void}
 */
export function injectWebRoutes(ctx, api, options = {}) {
  const candidates = new Map()
  let active
  let dispose
  const reconcile = () => {
    const next = candidates.get('webStartup') ?? candidates.get('webRuntime')
    if (next === active) return
    dispose?.()
    dispose = undefined
    active = next
    if (next) {
      dispose = mount(next.wctx, api, { ...options, trustedHosts: next.trustedHosts })
      options.logger?.info?.('workflow-bar API mounted at /workflow-bar/api')
    }
  }

  for (const name of ['webStartup', 'webRuntime']) {
    ctx.inject(['webServer', name], (wctx) => {
      if (typeof wctx?.webServer?.register !== 'function') {
        options.logger?.warn?.(`workflow-bar: "${name}" resolved without a web server; API not mounted`)
        return undefined
      }
      return wctx.effect(() => {
        const candidate = { wctx, trustedHosts: wctx[name]?.trustedHosts ?? [] }
        candidates.set(name, candidate)
        reconcile()
        return () => {
          if (candidates.get(name) === candidate) candidates.delete(name)
          reconcile()
        }
      })
    })
  }
}
