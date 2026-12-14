const { openNeuron } = require('../support/neuron')
const { DEFAULT } = require('../support/rpc')

test('NET-LC-02 配置不可写，缓冲期结束后提示失败，两次重试均未启动', async () => {
  const app = await openNeuron()
  app.rpc.readOnly = true
  await app.start(14_000)
  expect(app.latest.status).toBe('connecting')
  for (const [round, time] of [25_000, 45_000, 65_500].entries()) {
    await app.until(time)
    expect(app.latest).toMatchObject({ status: 'offline', startedBundledNode: false })
    expect(app.rpc.denied).toHaveLength(round + 1)
    expect(app.restarts).toBe(round)
  }
  expect(app.rpc.launches).toHaveLength(0)
})

test('NET-LC-03 三个端口全被占用，每次只尝试 9000 到 9002', async () => {
  const app = await openNeuron()
  const ports = [9000, 9001, 9002]
  app.rpc.busy = new Set(ports)
  await app.start(25_000)
  expect(app.rpc.ports).toEqual(ports)
  expect(app.latest.status).toBe('offline')

  await app.until(65_500)
  expect(app.restarts).toBe(2)
  expect(app.rpc.ports).toEqual([...ports, ...ports, ...ports])
  expect(app.rpc.launches).toHaveLength(0)
  expect(app.latest.status).toBe('offline')
})

test('NET-LC-06 恢复配置写权限后，下轮监控自动启动并保持在线', async () => {
  const app = await openNeuron()
  app.rpc.readOnly = true
  await app.start(25_000)
  expect(app.latest.status).toBe('offline')
  expect(app.rpc.launches).toHaveLength(0)

  app.rpc.readOnly = false
  await app.until(35_000)
  expect(app.latest).toMatchObject({ status: 'online', startedBundledNode: true })
  expect(Number(app.node.tipBlockNumber)).toBeGreaterThan(0)
  await app.until(65_500)
  expect(await app.healthChecks()).toEqual([false, true])
  expect(app.restarts).toBe(1)
  expect(app.rpc.launches).toHaveLength(1)
  expect(app.latest.status).toBe('online')
})

test('NET-LC-07 识别已有外部节点后，即使区块头不可读也不自动接管', async () => {
  const app = await openNeuron()
  const { rpc } = app
  rpc.external = true
  rpc.busy.add(9000)
  rpc.headers = 'error'
  await app.start(65_500)

  expect(rpc.requests[0]).toMatchObject({ url: DEFAULT, method: 'local_node_info', ok: true })
  expect(rpc.calls('get_tip_header', 60_000).length).toBeGreaterThan(0)
  expect(new Set(rpc.requests.map(r => r.url))).toEqual(new Set([DEFAULT]))
  expect(app.latest.connected).toBe(false)
  expect(rpc.launches).toHaveLength(0)
  expect(app.restarts).toBe(0)
})
