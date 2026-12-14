const { openNeuron } = require('../support/neuron')

test.each([
  ['找不到可执行文件', 'missing'],
  ['启动后立刻退出', 'crash'],
])('NET-LC-08 %s，重试失败后不应继续声称节点已启动', async (_, error) => {
  const app = await openNeuron()
  app.rpc.startError = error
  await app.start()

  for (const [round, time] of [25_000, 45_000, 65_500].entries()) {
    await app.until(time)
    expect(app.rpc.exits).toHaveLength(round + 1)
    expect(app.restarts).toBe(round)
    expect(app.latest.at).toBeGreaterThan(app.rpc.exits.at(-1))
    expect(app.latest).toMatchObject({ connected: false, startedBundledNode: false, status: 'offline' })
    expect(app.node.startedBundledNode).toBe(false)
  }
})

test('NET-LC-08 在线后进程退出，应先提示断开，再由监控恢复', async () => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')

  app.rpc.crash()
  await app.until(25_000)
  expect(app.latest).toMatchObject({ status: 'offline', startedBundledNode: false })

  await app.until(35_000)
  expect(app.restarts).toBe(1)
  expect(app.latest.status).toBe('online')
})
