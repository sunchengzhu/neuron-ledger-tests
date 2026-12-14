const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { fakeNode, DEFAULT } = require('./rpc')

const originalFetch = global.fetch
let profile, clock, node, subscription

afterEach(async () => {
  try {
    subscription?.unsubscribe()
    node?.stop()
    if (node) await require('wallet/src/services/monitor').stopMonitor()
    const { dataSource } = require('wallet/src/database/chain/ormconfig')
    for (const db of Object.values(dataSource)) if (db?.isInitialized) await db.destroy()
  } finally {
    clock?.uninstall()
    node = clock = subscription = undefined
    global.fetch = originalFetch
    jest.restoreAllMocks()
    if (profile) fs.rmSync(profile, { recursive: true, force: true })
  }
})

async function openNeuron() {
  // 在读取 Neuron 的单例之前隔离钱包目录、后台扫描、硬件与网络。
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'neuron-ledger-'))
  jest.doMock('electron', () => ({ app: { getPath: () => profile, getLocale: () => 'en' } }))
  jest.doMock('wallet/src/utils/logger', () => ({
    info() {},
    error() {},
    debug() {},
    warn() {},
    transports: { file: { getFile: () => ({ path: path.join(profile, 'main.log') }) } },
  }))
  jest.doMock('wallet/src/utils/redist-check', () => async () => true)
  jest.doMock('wallet/src/block-sync-renderer', () => ({
    resetSyncTaskQueue: { asyncPush() {} },
    switchToNetwork() {},
  }))
  jest.doMock(
    'wallet/src/controllers/networks/chain-info',
    () =>
      class {
        async load() {
          return false
        }
      }
  )
  jest.dontMock('@magickbase/hw-app-ckb')
  jest.doMock('@ledgerhq/hw-transport-node-hid', () => ({ open: jest.fn() }))
  const rpc = fakeNode()
  const networks = require('wallet/src/services/networks').default.getInstance()
  await networks.activate('light_client')
  expect(networks.getCurrent()).toMatchObject({
    chain: 'light_client_mainnet',
    readonly: true,
    remote: DEFAULT,
  })
  const settings = require('wallet/src/services/settings').default.getInstance()
  expect(settings.locale).toBe('en')
  require('wallet/src/locales/i18n').changeLanguage(settings.locale)
  const dir = settings.getNodeDataPath()
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'ckb_light.toml'), '[rpc]\nlisten_address = "127.0.0.1:9000"\n')

  const Controller = require('wallet/src/controllers/networks').default
  const monitor = require('wallet/src/services/monitor/ckb-monitor').default.prototype
  const { ConnectionStatusSubject } = require('wallet/src/models/subjects/node')
  const { NetworkListSubject } = require('wallet/src/models/subjects/networks')
  const { debounceTime } = require('rxjs/operators')
  const { getConnectionStatus } = require('ui/utils/getConnectionStatus')
  const check = jest.spyOn(monitor, 'isLiving')
  const restart = jest.spyOn(monitor, 'restart')
  const events = []

  // 测试模式下控制器会跳过启动，临时打开真实入口，数据目录仍然隔离。
  async function run(action) {
    const env = require('wallet/src/env').default
    env.isTestMode = false
    try {
      await new Controller()[action]()
    } finally {
      env.isTestMode = true
    }
  }

  return {
    rpc,
    events,
    networks,
    healthChecks: () => Promise.all(check.mock.results.map(result => result.value)),
    get restarts() {
      return restart.mock.calls.length
    },
    get node() {
      return node
    },
    get latest() {
      return events.at(-1)
    },
    get cachedUrl() {
      return NetworkListSubject.value.currentNetworkList.find(n => n.id === 'light_client')?.remote
    },
    async start(ms = 17_000) {
      // SQLite 和 Ledger 初始化后再开始虚拟计时。模拟渲染层的 URL 过滤与 15 秒缓冲。
      clock = require('@sinonjs/fake-timers')
        .withGlobal(globalThis)
        .install({
          now: 0,
          toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
        })
      subscription = ConnectionStatusSubject.pipe(debounceTime(50)).subscribe(event => {
        if (event.url !== this.cachedUrl) return
        const sample = { ...event, isTimeout: clock.now > 15_000 }
        events.push({ ...sample, at: clock.now, status: getConnectionStatus(sample) })
      })
      node = require('wallet/src/services/node').default.getInstance()
      await run('start')
      await this.until(ms)
    },
    async until(ms) {
      const offset = events.length
      await clock.tickAsync(ms - clock.now)
      return events.slice(offset)
    },
    ignoreExternal: () => run('startNodeIgnoreExternal'),
  }
}

module.exports = { openNeuron }
