const { openNeuron } = require('../support/neuron')

// 固定观测时长，输出每轮真实结果，不规定产品未来应该如何重试。
test.each([
  ['NET-LC-10 节点信息和区块头都不可读', 'error'],
  ['NET-LC-15 节点信息不可读，区块头正常', 'ok'],
])('%s', async (scenario, headers) => {
  const app = await openNeuron()
  await app.start()
  expect(app.latest.status).toBe('online')
  app.rpc.info = 'error'
  app.rpc.headers = headers

  for (const time of [45_000, 65_500]) {
    const since = Date.now()
    const fresh = await app.until(time)
    const tips = app.rpc.calls('get_tip_header', Math.max(since, app.rpc.launches.at(-1).at))
    expect(tips.length).toBeGreaterThan(0)
    expect(tips.some(r => r.ok)).toBe(headers === 'ok')
    expect(app.rpc.calls('local_node_info', since).length).toBeGreaterThan(0)
    expect(fresh.length).toBeGreaterThan(0)
    console.log(scenario, {
      seconds: time / 1000,
      restarts: app.restarts,
      status: app.latest.status,
      height: app.node.tipBlockNumber,
    })
  }
})
