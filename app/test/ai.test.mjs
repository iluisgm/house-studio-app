// Prueba la conexión de proveedores de IA de punta a punta contra servidores simulados (sin claves ni red).
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { createServer } from 'vite'

const KEY = 'clave-de-prueba-123'
const tmp = await mkdtemp(path.join(os.tmpdir(), 'house-studio-test-'))
process.env.HOUSE_STUDIO_CONFIG_DIR = tmp
// Credenciales "del entorno": la app no debe usarlas jamás.
process.env.ANTHROPIC_API_KEY = 'clave-del-entorno'
process.env.ANTHROPIC_AUTH_TOKEN = 'token-del-entorno'
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:9/'

let vite, api, fake, fakeUrl
/** Peticiones recibidas por el proveedor simulado y respuestas que debe dar, en orden. */
let seen = []
let replies = []

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** Escribe el texto en trozos que cortan líneas y caracteres por la mitad. */
async function writeSplit(res, text) {
  const b = Buffer.from(text)
  for (let i = 0; i < b.length; i += 37) {
    res.write(b.subarray(i, i + 37))
    if (i % 370 === 0) await sleep(1)
  }
}
const oa = (events, crlf = false) => ({ kind: 'sse', body: [...events.map((e) => `data: ${JSON.stringify(e)}`), 'data: [DONE]'].join(crlf ? '\r\n\r\n' : '\n\n') + '\n\n' })
const oaText = (t) => ({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] })
const oaCall = (args, finish = 'tool_calls') => {
  const cut = Math.floor(args.length / 2)
  return [
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'StructuredOutput', arguments: '' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(0, cut) } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(cut) } }] } }] },
    { choices: [{ delta: {}, finish_reason: finish }] },
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } },
  ]
}
function an(text, input, stop) {
  const ev = [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 7, output_tokens: 1 } } }]
  let i = 0
  ev.push({ type: 'content_block_start', index: i, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_delta', index: i, delta: { type: 'signature_delta', signature: 'firma' } }, { type: 'content_block_stop', index: i++ })
  if (text) ev.push({ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text } }, { type: 'content_block_stop', index: i++ })
  if (input) {
    const s = JSON.stringify(input)
    ev.push({ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: 'tu1', name: 'StructuredOutput', input: {} } })
    for (let k = 0; k < s.length; k += 11) ev.push({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: s.slice(k, k + 11) } })
    ev.push({ type: 'content_block_stop', index: i++ })
  }
  ev.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9 } }, { type: 'message_stop' })
  return { kind: 'sse', body: ev.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') }
}

before(async () => {
  fake = http.createServer(async (req, res) => {
    let raw = ''
    for await (const c of req) raw += c
    const entry = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null, closed: false }
    seen.push(entry)
    res.on('close', () => (entry.closed = !res.writableFinished))
    if (req.url.startsWith('/v1/models')) {
      const given = req.headers.authorization ?? req.headers['x-api-key'] ?? ''
      const ok = given.includes(KEY)
      res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify(ok ? { data: [{ id: 'empresa/chat:mini', display_name: 'Chat mini' }, { id: 'texto-embedding' }, { id: 'empresa/grande' }], has_more: false } : { error: { message: `Clave incorrecta: ${given}` } }))
    }
    const r = replies.shift()
    if (r.kind === 'json') {
      res.writeHead(r.status, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify(r.body))
    }
    if (r.kind === 'redirect') {
      res.writeHead(307, { Location: '/otro-sitio' })
      return res.end()
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    await writeSplit(res, r.body)
    if (r.hang) return
    res.end()
  })
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  fakeUrl = `http://127.0.0.1:${fake.address().port}/v1`
  vite = await createServer({ configFile: './vite.config.ts', logLevel: 'error', server: { port: 0, strictPort: false, host: '127.0.0.1' } })
  await vite.listen()
  api = `http://127.0.0.1:${vite.httpServer.address().port}`
})
after(async () => {
  await vite.close()
  fake.closeAllConnections()
  fake.close()
  await rm(tmp, { recursive: true, force: true })
})
beforeEach(() => {
  seen = []
  replies = []
})

const call = async (method, p, body) => {
  const res = await fetch(api + p, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}
const connect = (extra = {}) => call('POST', '/api/ai/provider', { provider: 'custom', baseUrl: fakeUrl, apiKey: KEY, ...extra })
const ready = async () => {
  await connect()
  await call('POST', '/api/ai/model', { model: 'empresa/chat:mini' })
  seen = []
}
const chat = async (mode = 'house', context = {}, signal) => {
  const res = await fetch(`${api}/api/ai/chat`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, context, messages: [{ role: 'user', content: [{ type: 'image', mediaType: 'image/png', data: 'aGk=' }, { type: 'text', text: 'hola' }] }] }) })
  if (!res.headers.get('content-type').includes('event-stream')) return { status: res.status, error: await res.json() }
  const events = (await res.text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(5)))
  return { status: res.status, events, text: events.filter((e) => e.type === 'text').map((e) => e.text).join('') }
}
const CLOSET = { closet: { id: 'c', name: 'c', width: 180, depth: 60, height: 240, loftHeight: null, columnWidth: 5, panelThickness: 1.8, doors: 'none', frameColor: '#fff', boardColor: '#fff', wallColor: '#fff', modules: [] } }
const proposal = (width) => ({ proposal: { summary: 'x', style: {}, modules: [{ type: 'drawers', x: 0, y: 0, width, height: 50, count: 2 }] }, catalog_items: null })

test('sin conexión: el estado lo dice y el chat no funciona', async () => {
  const s = await call('GET', '/api/ai/status')
  assert.deepEqual([s.body.configured, s.body.provider, s.body.reason], [false, null, 'not_connected'])
  assert.equal((await chat()).error.code, 'not_connected')
})

test('conectar: clave mala, clave buena y la clave nunca vuelve al navegador', async () => {
  const bad = await connect({ apiKey: 'mala' })
  assert.equal(bad.status, 401)
  assert.ok(!JSON.stringify(bad.body).includes('mala'))
  const ok = await connect()
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.body.models.map((m) => m.id), ['empresa/chat:mini', 'empresa/grande'])
  assert.deepEqual([ok.body.hasKey, ok.body.configured, ok.body.reason], [true, false, 'no_model'])
  const st = await call('GET', '/api/ai/status')
  assert.ok(!JSON.stringify([ok.body, st.body]).includes(KEY))
  const file = path.join(tmp, 'ai.json')
  assert.ok((await readFile(file, 'utf8')).includes(KEY))
  for (const u of [`/@fs/${file.replace(/\\/g, '/')}`, `/@fs/${file.replace(/\\/g, '/')}?raw`, `/@fs/${file.replace(/\\/g, '/')}?import&raw`, '/data/ai.json']) {
    assert.ok(!(await (await fetch(api + u)).text()).includes(KEY), u)
  }
})

test('la clave guardada no se envía a otra dirección', async () => {
  await connect()
  seen = []
  const other = fakeUrl.replace('127.0.0.1', 'localhost')
  const r = await call('POST', '/api/ai/provider', { provider: 'custom', baseUrl: other, apiKey: '' })
  assert.notEqual(r.status, 200)
  assert.ok(seen.every((s) => !s.headers.authorization))
  assert.equal((await connect({ apiKey: '' })).status, 200) // mismo sitio: se conserva
})

test('direcciones y orígenes no permitidos', async () => {
  for (const baseUrl of ['http://ejemplo.com/v1', 'ftp://localhost/v1', 'no-es-url', 'https://u:p@ejemplo.com/v1']) assert.equal((await connect({ baseUrl })).status, 400, baseUrl)
  const res = await fetch(`${api}/api/ai/status`, { headers: { Origin: 'https://malo.example' } })
  assert.equal(res.status, 403)
  const host = await new Promise((ok) => http.get(`${api}/api/ai/status`, { headers: { Host: 'malo.example' } }, (r) => ok(r.statusCode)))
  assert.equal(host, 403) // DNS rebinding
})

test('compatible con OpenAI: texto, imagen y propuesta troceada', async () => {
  await ready()
  replies = [oa([oaText('Hóla '), oaText('ñandú'), ...oaCall(JSON.stringify({ proposal: { summary: 's', items: [] }, catalog_items: null }))], true)]
  const r = await chat()
  assert.equal(r.text, 'Hóla ñandú')
  assert.equal(r.events.find((e) => e.type === 'proposal').input.summary, 's')
  assert.deepEqual(r.events.at(-1).usage, { input: 10, output: 5 })
  const b = seen[0].body
  assert.equal(b.model, 'empresa/chat:mini')
  assert.equal(b.messages[1].content[0].image_url.url, 'data:image/png;base64,aGk=')
  assert.ok(!JSON.stringify(b.tools).includes('"null"'))
})

test('compatible con OpenAI: sólo texto, corte, JSON roto, errores y redirección', async () => {
  await ready()
  replies = [oa([oaText('sólo texto'), { choices: [{ delta: {}, finish_reason: 'stop' }] }])]
  let r = await chat()
  assert.equal(r.events.some((e) => e.type === 'proposal'), false)
  replies = [oa(oaCall('{"proposal":{"summary":"a medias"', 'length'))]
  assert.match((await chat()).error.error, /se cortó/)
  replies = [{ kind: 'sse', body: `data: ${JSON.stringify(oaText('a'))}\n\n` }]
  assert.equal((await chat()).events.at(-1).type, 'error')
  replies = [oa(oaCall('{"proposal":{'))]
  assert.match((await chat()).error.error, /formato/)
  replies = [{ kind: 'json', status: 401, body: { error: { message: `Incorrect API key: ${KEY}` } } }]
  r = await chat()
  assert.deepEqual([r.status, r.error.code], [401, 'bad_key'])
  replies = [{ kind: 'json', status: 400, body: { error: { message: `mal ${KEY}` } } }]
  assert.ok(!(await chat()).error.error.includes(KEY))
  replies = [{ kind: 'json', status: 429, body: {} }]
  assert.equal((await chat()).status, 429)
  replies = [{ kind: 'redirect' }]
  assert.equal((await chat()).error.code, 'unreachable')
  assert.ok(!seen.some((s) => s.url === '/otro-sitio'))
})

test('compatible con OpenAI: una ronda de corrección del closet; si falla, vale la primera', async () => {
  await ready()
  replies = [oa([oaText('Idea'), ...oaCall(JSON.stringify(proposal(999)))]), oa([oaText('ruido'), ...oaCall(JSON.stringify(proposal(90)))])]
  let r = await chat('closet', CLOSET)
  assert.equal(r.events.find((e) => e.type === 'proposal').input.modules[0].width, 90)
  assert.match(r.text, /^Idea\n\n🔧/)
  assert.ok(!r.text.includes('ruido'))
  assert.equal(seen[1].body.messages.at(-1).tool_call_id, 'c1')
  replies = [oa(oaCall(JSON.stringify(proposal(999)))), { kind: 'json', status: 500, body: {} }]
  r = await chat('closet', CLOSET)
  assert.equal(r.events.find((e) => e.type === 'proposal').input.modules[0].width, 999)
})

test('cancelar en el navegador corta la petición al proveedor', async () => {
  await ready()
  replies = [{ ...oa([oaText('empiezo…')]), body: `data: ${JSON.stringify(oaText('empiezo…'))}\n\n`, hang: true }]
  const ctl = new AbortController()
  const p = chat('house', {}, ctl.signal).catch(() => 'cancelado')
  while (!seen.length) await sleep(10)
  await sleep(50)
  ctl.abort()
  assert.equal(await p, 'cancelado')
  for (let i = 0; i < 100 && !seen[0].closed; i++) await sleep(10)
  assert.ok(seen[0].closed)
})

test('Anthropic: usa sólo la clave dada, corrige y conserva los bloques de pensamiento', async () => {
  const { anthropicAdapter } = await vite.ssrLoadModule('/server/ai/anthropic.ts')
  const conn = { baseUrl: fakeUrl.replace(/\/v1$/, ''), apiKey: KEY }
  const texts = []
  const opts = { model: 'claude-opus-5-6', systemPrompt: 'fijo', context: 'cambia', content: [{ type: 'text', text: 'hola' }], jsonSchema: { type: 'object' }, onText: (t) => texts.push(t), signal: new AbortController().signal }
  assert.equal((await anthropicAdapter.listModels(conn, opts.signal)).length, 3)
  replies = [an('Idea', { proposal: { n: 1 } }, 'tool_use'), an('', { proposal: { n: 2 } }, 'tool_use')]
  const r = await anthropicAdapter.run(conn, { ...opts, review: (s) => (s.proposal.n === 1 ? { message: 'corrige', notice: 'aviso' } : null) })
  assert.deepEqual(r.structured, { proposal: { n: 2 } })
  assert.equal(texts.join(''), 'Idea\n\naviso')
  assert.deepEqual(r.usage, { input: 14, output: 18 })
  for (const s of seen) assert.deepEqual([s.headers['x-api-key'], s.headers.authorization], [undefined, `Bearer ${KEY}`]) // el SDK 1.x la envía así
  const [, first, second] = seen
  assert.deepEqual(first.body.system[0].cache_control, { type: 'ephemeral' })
  assert.deepEqual(first.body.tool_choice, { type: 'auto', disable_parallel_tool_use: true })
  assert.equal(second.body.messages[1].content[0].signature, 'firma')
  assert.equal(second.body.messages[2].content[0].tool_use_id, 'tu1')

  replies = [an('sólo texto', null, 'end_turn')]
  assert.equal((await anthropicAdapter.run(conn, opts)).structured, null)
  replies = [an('', { proposal: {} }, 'max_tokens')]
  await assert.rejects(anthropicAdapter.run(conn, opts), /se cortó/)
  replies = [an('', null, 'refusal')]
  await assert.rejects(anthropicAdapter.run(conn, opts), /no quiso/)
  await assert.rejects(anthropicAdapter.listModels({ ...conn, apiKey: 'mala' }, opts.signal), (e) => e.code === 'bad_key' && !e.message.includes('mala'))
})

test('desconectar borra la clave', async () => {
  await connect()
  const r = await call('DELETE', '/api/ai/provider')
  assert.deepEqual([r.body.provider, r.body.hasKey], [null, false])
  await assert.rejects(readFile(path.join(tmp, 'ai.json')))
})
