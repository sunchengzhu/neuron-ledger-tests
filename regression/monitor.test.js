const { openNeuron } = require('../support/neuron')

test('NET-LC-04 区块高度不变，只要每轮仍读到区块头就保持在线', async () => {
  const app = await openNeuron()
  app.rpc.headers = 'fixed'
  await app.start()
  expect(app.node.tipBlockNumber).toBe('1')
  for (const [round, time] of [35_000, 65_500].entries()) {
    const since = Date.now()
    const fresh = await app.until(time)
    expect(app.rpc.calls('get_tip_header', since).length).toBeGreaterThan(1)
    expect(app.node.tipBlockNumber).toBe('1')
    expect(await app.healthChecks()).toEqual(Array(round + 1).fill(true))
    expect(fresh.length).toBeGreaterThan(0)
    for (const event of fresh) expect(event.status).toBe('online')
  }
  expect(app.restarts).toBe(0)
})

test('NET-LC-05 掉线后配置不可写，重启失败才从连接中转为失败', async () => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')

  app.rpc.info = 'error'
  app.rpc.headers = 'error'
  app.rpc.readOnly = true
  await app.until(25_000)
  expect(app.latest).toMatchObject({ status: 'connecting', startedBundledNode: true })
  expect(app.restarts).toBe(0)

  await app.until(45_000)
  expect(app.latest.at).toBeGreaterThan(app.rpc.denied[0])
  expect(app.latest).toMatchObject({ status: 'offline', startedBundledNode: false })
  await app.until(65_500)
  expect(app.rpc.denied).toHaveLength(2)
  expect(app.rpc.launches).toHaveLength(1)
  expect(app.latest.status).toBe('offline')
})

test('NET-LC-12 节点信息一直无响应，每次都等足 15 秒才重启', async () => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')

  const since = Date.now()
  app.rpc.info = 'pending'
  app.rpc.headers = 'error'
  for (const [round, time] of [31_000, 61_000].entries()) {
    await app.until(time)
    const pending = app.rpc.calls('local_node_info', since)
    expect(pending).toHaveLength(round + 1)
    const deadline = pending[round].at + 15_000
    await app.until(deadline - 1)
    expect(app.latest.at).toBeGreaterThan(pending[round].at)
    expect(app.restarts).toBe(round)
    await app.until(deadline + 100)
    expect(app.restarts).toBe(round + 1)
    expect(app.rpc.launches).toHaveLength(round + 2)
  }
  await app.until(76_000)
  for (const event of app.events.filter(e => e.at > since)) expect(event.connected).toBe(false)
})

test('NET-LC-13 仅区块头查询失败，响应恢复后直接上线', async () => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')
  const height = Number(app.node.tipBlockNumber)

  app.rpc.headers = 'error'
  await app.until(35_000)
  expect(app.latest.status).toBe('connecting')
  expect(Number(app.node.tipBlockNumber)).toBe(height)
  expect(await app.healthChecks()).toEqual([true])

  app.rpc.headers = 'ok'
  await app.until(45_000)
  expect(app.latest.status).toBe('online')
  expect(Number(app.node.tipBlockNumber)).toBeGreaterThan(height)
  await app.until(65_500)
  expect(await app.healthChecks()).toEqual([true, true])
  expect(app.restarts).toBe(0)
  expect(app.latest.status).toBe('online')
})

test('NET-LC-14 两种查询都失败，重启恢复后下一轮不再重启', async () => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')
  const height = Number(app.node.tipBlockNumber)

  app.rpc.headers = 'error'
  app.rpc.info = 'error'
  app.rpc.onLaunch = () => {
    app.rpc.headers = 'ok'
    app.rpc.info = 'ok'
  }
  await app.until(25_000)
  expect(app.latest.status).toBe('connecting')

  await app.until(35_000)
  const attempts = app.rpc.calls('local_node_info', 25_000)
  expect(attempts).toHaveLength(3)
  expect(attempts.at(-1).at).toBeLessThanOrEqual(app.rpc.launches[1].at)
  expect(await app.healthChecks()).toEqual([false])
  expect(app.latest.status).toBe('online')
  expect(Number(app.node.tipBlockNumber)).toBeGreaterThan(height)
  await app.until(65_500)
  expect(await app.healthChecks()).toEqual([false, true])
  expect(app.restarts).toBe(1)
  expect(app.rpc.launches).toHaveLength(2)
  expect(app.latest.status).toBe('online')
})
