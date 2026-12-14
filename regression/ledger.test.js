const { openNeuron } = require('../support/neuron')
const { importLedger } = require('../support/ledger')
const {
  walletDB,
  watchWallet,
  savePayment,
  paymentHash,
  select,
  currentWallet,
} = require('../support/wallets')

test('NET-LC-01 断开 Ledger 后，轻客户端仍连续两轮在线', async () => {
  const app = await openNeuron()
  await walletDB(app)
  const ledger = await importLedger()
  await app.start()
  expect(app.latest.status).toBe('online')
  expect(app.rpc.launches[0].binary).toMatch(/ckb-light-client(?:\.exe)?$/)

  await ledger.disconnect()
  for (const [round, time] of [35_000, 65_500].entries()) {
    const height = Number(app.node.tipBlockNumber)
    const fresh = await app.until(time)
    expect(await app.healthChecks()).toEqual(Array(round + 1).fill(true))
    expect(Number(app.node.tipBlockNumber)).toBeGreaterThan(height)
    expect(fresh.length).toBeGreaterThan(0)
    for (const event of fresh) expect(event).toMatchObject({ status: 'online', startedBundledNode: true })
  }
  expect(app.restarts).toBe(0)
  expect(app.rpc.launches).toHaveLength(1)
  ledger.expectNoAccess()
})

test.each([
  ['节点在线', false, 'online'],
  ['配置不可写', true, 'offline'],
])('NET-LC-11 %s时断开 Ledger，切换钱包只能看到各自的收款', async (_, readOnly, status) => {
  const app = await openNeuron()
  const db = await walletDB(app)
  const watch = await watchWallet()
  const ledger = await importLedger()
  await savePayment(db, ledger.wallet, 123)
  const empty = { id: watch.id, shannon: '0', count: 0, hashes: [] }
  const paid = { id: ledger.wallet.id, shannon: '12300000000', count: 1, hashes: [paymentHash] }
  expect(await currentWallet()).toEqual(paid)

  app.rpc.readOnly = readOnly
  await app.start(14_000)
  await select(watch)
  await ledger.disconnect()
  const first = await currentWallet()
  expect(first).toEqual(empty)
  const frames = [{ ...app.latest, ...first }]
  if (readOnly) {
    expect(app.rpc.denied).toHaveLength(1)
    expect(app.latest.status).toBe('connecting')
  }

  async function checkWallet(expected, time) {
    const data = await currentWallet()
    expect(data).toEqual(expected)
    const fresh = await app.until(time)
    expect(fresh.length).toBeGreaterThan(0)
    for (const event of fresh) expect(event.status).toBe(status)
    frames.push({ ...app.latest, ...data })
    ledger.expectNoAccess()
  }

  await checkWallet(empty, 25_000)
  await select(ledger.wallet)
  await checkWallet(paid, 45_000)
  await select(watch)
  await checkWallet(empty, 65_500)
  expect(app.rpc.launches).toHaveLength(readOnly ? 0 : 1)
  if (readOnly && process.env.NEURON_FRAMES) {
    require('node:fs').writeFileSync(process.env.NEURON_FRAMES, JSON.stringify(frames))
  }
})
