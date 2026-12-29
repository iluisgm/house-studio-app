// Prueba la conexión MCP de punta a punta: una IA simulada llama por HTTP y una pestaña simulada ejecuta con el código real de la app.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { createServer } from 'vite'

const tmp = await mkdtemp(path.join(os.tmpdir(), 'house-studio-mcp-'))
process.env.HOUSE_STUDIO_CONFIG_DIR = tmp
// Lo mínimo del navegador que tocan los almacenes al cargarse. Sin localStorage el proyecto vive sólo en memoria (y zustand avisa).
const warn = console.warn
console.warn = (...a) => String(a[0]).includes('zustand persist') || warn(...a)
globalThis.document = { documentElement: { dataset: {}, style: {} } }

let vite, api, key, app, store, tab

const post = async (p, body, headers = {}) => {
  const res = await fetch(api + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const text = await res.text()
  // MCP puede contestar con JSON o con un evento SSE
  const json = res.headers.get('content-type')?.includes('event-stream') ? /^data: (.*)$/m.exec(text)[1] : text
  return { status: res.status, body: json ? JSON.parse(json) : null }
}
const rpc = (method, params = {}, headers = {}) =>
  post('/mcp', { jsonrpc: '2.0', id: 1, method, params }, { Accept: 'application/json, text/event-stream', Authorization: `Bearer ${key}`, ...headers })
const callRaw = async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).body
const call = async (name, args) => {
  const { result, error } = await callRaw(name, args)
  assert.ok(result && !result.isError, `${name}: ${JSON.stringify(error ?? result.content)}`)
  return JSON.parse(result.content[0].text)
}
const callError = async (name, args) => {
  const { result, error } = await callRaw(name, args)
  assert.ok(error || result.isError, `${name} debía fallar`)
  return error?.message ?? result.content[0].text
}

/** Pestaña simulada: la misma conversación que src/mcp/bridge.ts, sin navegador. */
async function openTab(id, focusedAt, run = (t, a) => app.runTool(t, a)) {
  const ctl = new AbortController()
  const res = await fetch(`${api}/api/mcp/events?tab=${id}`, { signal: ctl.signal })
  assert.equal(res.status, 200)
  const seen = []
  void (async () => {
    let buf = ''
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      buf += chunk
      let i
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const msg = buf.slice(0, i)
        buf = buf.slice(i + 2)
        if (!msg.startsWith('data: ')) continue
        const ev = JSON.parse(msg.slice(6))
        if (ev.type !== 'call') continue
        seen.push(ev.tool)
        try {
          const result = await run(ev.tool, ev.args)
          if (result !== undefined) await post('/api/mcp/result', { id: ev.id, ok: true, result })
        } catch (e) {
          await post('/api/mcp/result', { id: ev.id, ok: false, error: e.message })
        }
      }
    }
  })().catch(() => {})
  if (focusedAt) await post('/api/mcp/tab', { tab: id, focusedAt })
  return { seen, close: () => ctl.abort() }
}

const start = async () => {
  vite = await createServer({ configFile: './vite.config.ts', logLevel: 'error', server: { port: 0, strictPort: false, host: '127.0.0.1' } })
  await vite.listen()
  api = `http://127.0.0.1:${vite.httpServer.address().port}`
}
before(async () => {
  await start()
  app = await vite.ssrLoadModule('/src/mcp/run.ts')
  store = await vite.ssrLoadModule('/src/store/useProject.ts')
  await post('/api/mcp/enabled', { enabled: true })
  key = (await post('/api/mcp/key', {})).body.key
  tab = await openTab('pestana-1', Date.now())
})
after(async () => {
  tab?.close()
  await vite.close()
  await rm(tmp, { recursive: true, force: true })
})
beforeEach(() => {
  store.useProject.getState().resetProject()
  store.useProject.temporal.getState().clear()
})

/* ------------------------------------------------------------ conexión */

test('sin clave, con otra clave o desde otra página no se entra', async () => {
  assert.equal((await rpc('tools/list', {}, { Authorization: '' })).status, 401)
  assert.equal((await rpc('tools/list', {}, { Authorization: 'Bearer hs_otra' })).status, 401)
  assert.equal((await rpc('tools/list', {}, { Origin: 'http://localhost:3000' })).status, 403)
  for (const p of ['/api/mcp/key', '/api/mcp/enabled', '/api/mcp/new-key']) assert.equal((await post(p, {}, { Origin: 'http://localhost:3000' })).status, 403)
  assert.equal((await fetch(`${api}/api/mcp/events?tab=pestana-x`, { headers: { Origin: 'https://malo.example' } })).status, 403)
  assert.equal((await fetch(`${api}/.well-known/oauth-protected-resource`)).status, 404)
})

test('un dominio ajeno que apunte a este equipo no consigue la clave ni entra', async () => {
  const port = new URL(api).port
  // fetch no deja cambiar Host
  const ask = (p, host, body = {}) =>
    new Promise((resolve, reject) => {
      const headers = { Host: host, Origin: `http://${host}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${key}` }
      const req = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers }, (res) => {
        let text = ''
        res.on('data', (c) => (text += c))
        res.on('end', () => resolve({ status: res.statusCode, text }))
      })
      req.on('error', reject)
      req.end(JSON.stringify(body))
    })
  assert.equal((await ask('/api/mcp/key', `127.0.0.1:${port}`)).status, 200) // la petición de control sí funciona
  for (const p of ['/api/mcp/key', '/api/mcp/new-key', '/mcp']) {
    const res = await ask(p, `malo.example:${port}`, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    assert.equal(res.status, 403, p)
    assert.ok(!res.text.includes(key), p)
  }
})

test('se presenta, lista las herramientas y dice cuáles sólo leen', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'ia-de-prueba', version: '1' } })
  assert.equal(init.status, 200)
  assert.match(init.body.result.instructions, /get_project/)
  const { tools } = (await rpc('tools/list')).body.result
  const by = Object.fromEntries(tools.map((t) => [t.name, t]))
  assert.equal(by.get_project.annotations.readOnlyHint, true)
  assert.equal(by.delete_elements.annotations.destructiveHint, true)
  for (const t of tools) assert.equal(t.inputSchema.type, 'object', t.name)
})

test('apagada no entra nadie, y cambiar la clave anula la anterior', async () => {
  await post('/api/mcp/enabled', { enabled: false })
  assert.equal((await rpc('tools/list')).status, 403)
  await post('/api/mcp/enabled', { enabled: true })
  assert.equal((await rpc('tools/list')).status, 200)
  const old = key
  await post('/api/mcp/new-key', {})
  key = (await post('/api/mcp/key', {})).body.key
  assert.notEqual(key, old)
  assert.equal((await rpc('tools/list', {}, { Authorization: `Bearer ${old}` })).status, 401)
  assert.equal((await rpc('tools/list')).status, 200)
})

test('con dos pestañas sólo trabaja la última que tuvo el foco; una sin presentar no recibe nada', async () => {
  const other = await openTab('pestana-2', Date.now() + 5)
  const silent = await openTab('pestana-3', 0)
  tab.seen.length = 0
  await call('get_project')
  assert.deepEqual([tab.seen.length, other.seen.length, silent.seen.length], [0, 1, 0])
  other.close()
  silent.close()
  await new Promise((r) => setTimeout(r, 100))
  await call('get_project')
  assert.equal(tab.seen.length, 1)
})

test('sin pestaña abierta, o si se cierra a mitad, la IA recibe una explicación', async () => {
  const dying = await openTab('pestana-4', Date.now() + 5, () => {
    setTimeout(() => dying.close(), 20)
  })
  assert.match(await callError('get_project'), /se cerró o se recargó/)
  tab?.close()
  await new Promise((r) => setTimeout(r, 100))
  assert.match(await callError('get_project'), /no está abierto/)
  tab = await openTab('pestana-1', Date.now())
})

test('reiniciar el servidor no obliga a la IA a volver a conectarse', async () => {
  tab?.close()
  await vite.close()
  await start()
  tab = await openTab('pestana-1', Date.now())
  assert.ok((await call('get_project')).rooms.length)
  // y el panel sabe que hay una IA trabajando aunque no haya vuelto a presentarse
  assert.ok((await post('/api/mcp/enabled', { enabled: true })).body.client)
})

/* ------------------------------------------------------------ diseño */

const project = () => store.useProject.getState().project
const steps = () => store.useProject.temporal.getState().pastStates.length

test('crea habitaciones con medidas interiores exactas, pared compartida y un solo paso de deshacer', async () => {
  await call('new_house')
  const before = steps()
  const r = await call('create_rooms', {
    rooms: [
      { name: 'Sala', width: 500, length: 400, floor: 'marble' },
      { name: 'Cocina', width: 300, length: 400, next_to: 'Sala' },
      { name: 'Baño', width: 200, length: 150, next_to: 'Sala', side: 'below', align: 'end', wall_thickness: 20 },
    ],
  })
  assert.deepEqual(r.notes, [])
  const by = Object.fromEntries(r.rooms.map((x) => [x.name, x]))
  assert.deepEqual([by.Sala.interior.x, by.Sala.interior.y, by.Sala.interior.width, by.Sala.interior.length], [0, 0, 500, 400])
  assert.deepEqual([by.Cocina.interior.width, by.Cocina.interior.length, by.Cocina.interior.x], [300, 400, 512])
  assert.deepEqual([by['Baño'].interior.width, by['Baño'].interior.length], [200, 150])
  assert.equal(by.Sala.floor, 'marble')
  assert.equal(by.Sala.wall_ids.filter((w) => by.Cocina.wall_ids.includes(w)).length, 1)
  assert.equal(steps(), before + 1)
  await call('undo')
  assert.equal(project().house.walls.length, 0)
  await call('redo')
  assert.equal(project().house.walls.length > 0, true)
})

test('no crea una habitación encima de otra y deja todo como estaba', async () => {
  const before = JSON.stringify(project())
  const n = steps()
  assert.match(await callError('create_rooms', { rooms: [{ name: 'Nueva', width: 200, length: 200 }, { name: 'Encima', width: 300, length: 300, x: 50, y: 50 }] }), /quedaría encima/)
  assert.equal(JSON.stringify(project()), before)
  assert.equal(steps(), n)
})

test('agrandar una habitación empuja lo que hay más allá sin deformarlo', async () => {
  await call('new_house')
  const made = await call('create_rooms', { rooms: [{ name: 'A', width: 400, length: 300 }, { name: 'B', width: 300, length: 300, next_to: 'A' }] })
  const b = made.rooms.find((x) => x.name === 'B')
  const right = made.rooms && project().house.walls.find((w) => b.wall_ids.includes(w.id) && w.a.x === w.b.x && w.a.x > 600)
  const door = (await call('add_openings', { openings: [{ type: 'door', wall_id: right.id }] })).openings[0]
  await call('add_items', { items: [{ kind: 'box', width: 40, depth: 40, height: 40, room: 'B' }] })
  const r = await call('update_rooms', { rooms: [{ room: 'A', width: 450, name: 'Sala' }] })
  const by = Object.fromEntries(r.rooms.map((x) => [x.name, x]))
  assert.equal(by.Sala.interior.width, 450)
  assert.deepEqual([by.B.interior.width, by.B.interior.x], [300, b.interior.x + 50])
  const p = await call('get_project')
  assert.equal(p.items[0].room, 'B')
  assert.equal(p.openings[0].offset, door.offset)
  assert.deepEqual(p.problems, [])
})

test('dividir una habitación conserva su piso', async () => {
  const [sala] = (await call('get_project')).rooms
  await call('update_rooms', { rooms: [{ room: sala.id, name: 'Sala', floor: 'tile' }] })
  const r = await call('add_walls', { walls: [{ from: { x: 0, y: 200 }, to: { x: 480, y: 200 } }] })
  assert.equal(r.rooms.length, 3)
  assert.equal(r.rooms.filter((x) => x.floor === 'tile').length, 2)
  assert.equal(r.rooms.filter((x) => x.name === 'Sala').length, 1)
})

test('coloca contra la pared, cambia medidas sin despegar, pinta y avisa de los choques', async () => {
  await call('new_house')
  const { rooms } = await call('create_rooms', { rooms: [{ name: 'Sala', width: 500, length: 400 }, { name: 'Cocina', width: 300, length: 400, next_to: 'Sala' }] })
  const shared = rooms[0].wall_ids.find((w) => rooms[1].wall_ids.includes(w))
  const sofa = (await call('search_catalog', { query: 'sofás', limit: 1 })).items[0]
  assert.match(await callError('add_items', { items: [{ catalog_id: sofa.catalog_id, wall_id: shared }] }), /varias habitaciones/)
  const placed = await call('add_items', { items: [{ catalog_id: sofa.catalog_id, wall_id: shared, room: 'Sala' }] })
  const it = placed.items[0]
  assert.deepEqual(placed.problems, [])
  assert.equal(it.room, 'Sala')
  assert.equal(it.x + it.depth / 2, 500) // la espalda toca la cara de la pared
  assert.equal(it.rotation, 90) // mira hacia −x, hacia la sala
  const big = await call('update_items', { items: [{ id: it.id, width: 260, depth: it.depth + 20, color: '#336699' }] })
  assert.equal(big.items[0].x + big.items[0].depth / 2, 500)
  assert.deepEqual([big.items[0].width, big.items[0].color], [260, '#336699'])
  assert.deepEqual(big.problems, [])
  const clash = await call('add_items', { items: [{ kind: 'table', width: 90, depth: 90, height: 75, x: big.items[0].x, y: big.items[0].y }] })
  assert.match(clash.problems[0], /choca con/)
  await call('undo', { steps: 2 })
  assert.equal(project().house.items[0].width, sofa.width)
})

test('respeta los objetos bloqueados', async () => {
  const { items } = await call('add_items', { items: [{ kind: 'box', width: 40, depth: 40, height: 40, x: 100, y: 100, locked: true }] })
  assert.match(await callError('update_items', { items: [{ id: items[0].id, x: 200 }] }), /bloqueado/)
  await call('update_items', { items: [{ id: items[0].id, color: '#ff0000' }] })
  await call('update_items', { items: [{ id: items[0].id, x: 200, locked: false }] })
  assert.equal(project().house.items[0].x, 200)
})

test('las puertas y ventanas deben caber', async () => {
  const w = (await call('get_project')).walls.find((x) => x.id === 'w_oeste')
  assert.match(await callError('add_openings', { openings: [{ type: 'window', wall_id: w.id, width: 500 }] }), /no cabe/)
  assert.match(await callError('add_openings', { openings: [{ type: 'window', wall_id: w.id, height: 200 }] }), /de alto/)
  const r = await call('add_openings', { openings: [{ type: 'window', wall_id: w.id, offset: 10 }] })
  assert.equal(r.openings[0].offset, 62)
  assert.equal(r.notes.length, 1)
})

test('mover una esquina arrastra las paredes unidas', async () => {
  const r = await call('update_walls', { walls: [{ id: 'w_norte', from: { x: -50, y: 0 } }] })
  assert.deepEqual(r.walls.find((w) => w.id === 'w_oeste').b, { x: -50, y: 0 })
  assert.equal(r.rooms.length, 2)
})

test('closets: crea con plantilla, edita módulos y avisa', async () => {
  const { closet } = await call('save_closet', { name: 'Pasillo', width: 200, height: 240, loft_height: null, preset: 'double' })
  assert.equal(closet.name, 'Pasillo')
  assert.ok(closet.modules.length)
  const e = await call('edit_closet_modules', { closet_id: closet.id, delete: closet.modules.map((m) => m.id), add: [{ type: 'drawers' }] })
  assert.deepEqual(e.closet.modules.map((m) => m.type), ['drawers'])
  const out = await call('edit_closet_modules', { closet_id: closet.id, update: [{ id: e.closet.modules[0].id, x: 190 }] })
  assert.match(JSON.stringify(out.closet.problems), /se sale/)
})

test('pinta toda la casa, borra y rechaza datos imposibles', async () => {
  await call('update_walls', { walls: [{ id: 'w_norte', color: '#112233' }] })
  await call('set_house_style', { wall_color: '#ddeeff', floor: 'carpet', wall_height: 270 })
  assert.ok(project().house.walls.every((w) => !w.color && w.height === 270))
  assert.match(await callError('delete_elements', { ids: ['w_medio', 'no_existe'] }), /no existe/)
  assert.equal(project().house.walls.length, 5)
  const r = await call('delete_elements', { ids: ['w_medio'] })
  assert.deepEqual([r.deleted, r.rooms.length], [2, 1]) // la pared y su puerta
  await callError('update_walls', { walls: [{ id: 'w_norte', color: 'rojo' }] })
  await callError('add_items', { items: [{ kind: 'sofa', width: -5, depth: 1, height: 1 }] })
  await callError('no_existe')
})
