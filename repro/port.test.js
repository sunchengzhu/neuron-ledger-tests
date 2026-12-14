const { openNeuron } = require('../support/neuron')
const { DEFAULT, FALLBACK } = require('../support/rpc')

// 节点能响应、钱包发往正确地址、监控不再误重启，三个条件缺一不可。
async function checkFallback(app, restarts) {
  const { rpc } = app
  expect(rpc.listening).toBe(FALLBACK)
  const Rpc = require('wallet/src/services/rpc-service').default
  const probe = new Rpc(FALLBACK, app.networks.getCurrent().type, 1)
  await expect(probe.localNodeInfo()).resolves.toHaveProperty('version')
  expect(Number(await probe.getTipBlockNumber())).toBeGreaterThan(0)

  const offset = rpc.requests.length // 排除上面的独立探测
  const fresh = await app.until(65_500)
  for (const method of ['get_tip_header', 'local_node_info']) {
    const calls = rpc.requests.slice(offset).filter(r => r.method === method)
    expect(new Set(calls.map(r => r.url))).toEqual(new Set([FALLBACK]))
    expect(calls.every(r => r.ok)).toBe(true)
  }
  expect(app.networks.getCurrent().remote).toBe(FALLBACK)
  expect(app.cachedUrl).toBe(FALLBACK)
  expect(app.restarts).toBe(restarts)
  expect(fresh.length).toBeGreaterThan(0)
  for (const event of fresh) expect(event).toMatchObject({ status: 'online', url: FALLBACK })
}

test('NET-LC-09 普通启动时 9000 被非节点占用，钱包应访问 9001', async () => {
  const app = await openNeuron()
  app.rpc.busy.add(9000)
  await app.start()
  expect(app.rpc.calls('local_node_info').map(r => r.url)).toEqual([DEFAULT, DEFAULT, DEFAULT])
  await checkFallback(app, 0)
})

test('NET-LC-09 监控重启换到 9001 后，下一轮应识别新地址', async () => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')
  app.rpc.busy.add(9000)
  app.rpc.info = 'error'
  app.rpc.onLaunch = () => {
    app.rpc.info = 'ok'
  }
  await app.until(35_000)
  expect(app.rpc.launches.map(p => p.url)).toEqual([DEFAULT, FALLBACK])
  await checkFallback(app, 1)
})

test('NET-LC-09 用户主动忽略外部节点后，钱包应访问 9001（正常对照）', async () => {
  const app = await openNeuron()
  app.rpc.busy.add(9000)
  app.rpc.external = true
  await app.start()
  expect(app.latest).toMatchObject({ status: 'online', url: DEFAULT })
  expect(app.rpc.launches).toHaveLength(0)

  await app.ignoreExternal()
  await app.until(19_000)
  await checkFallback(app, 0)
})
