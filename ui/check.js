const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { _electron: electron } = require('playwright-core')
const { paymentHash } = require('../support/wallets')

const neuron = path.resolve(process.env.NEURON_DIR || 'neuron')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'neuron-ui-'))

function captureFrames() {
  const file = path.join(profile, 'frames.json')
  execFileSync(process.execPath, ['run.js', 'regression', '-t', 'NET-LC-11.*配置不可写'], {
    env: { ...process.env, NEURON_FRAMES: file },
    stdio: 'inherit',
  })
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

async function buildPreview() {
  process.env.DISABLE_ESLINT_PLUGIN = 'true'
  const { build } = await import(pathToFileURL(path.join(neuron, 'node_modules/vite/dist/node/index.js')))
  const root = path.join(neuron, 'packages/neuron-ui')
  // 沿用 Neuron 的 Vite 配置，只在内存里替换 React 入口。
  await build({
    root,
    logLevel: 'error',
    plugins: [
      {
        name: 'neuron-preview',
        enforce: 'pre',
        load(id) {
          if (id === path.join(root, 'src/index.tsx'))
            return fs.readFileSync(path.join(__dirname, 'preview.jsx'), 'utf8')
        },
      },
    ],
    build: { outDir: path.join(profile, 'renderer'), minify: false, assetsInlineLimit: () => true },
  })
}

async function check() {
  const frames = captureFrames()
  const expected = [
    ['Connecting', '0', []],
    ['Synchronization failed', '0', []],
    ['Synchronization failed', '123', [paymentHash]],
    ['Synchronization failed', '0', []],
  ]
  assert.equal(frames.length, expected.length, 'Expected four snapshots from the wallet switch test')
  await buildPreview()
  const app = await electron.launch({
    executablePath: require(path.join(neuron, 'node_modules/electron')),
    args: [path.join(__dirname, 'host.js'), '--lang=en-US', '--user-data-dir=' + profile],
    env: { ...process.env, TEST_PROFILE: profile },
  })
  try {
    const page = await app.firstWindow()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.waitForFunction(() => typeof window.renderSnapshot === 'function')
    for (const [index, snapshot] of frames.entries()) {
      await page.evaluate(frame => window.renderSnapshot(frame), snapshot)
      const [status, balance, hashes] = expected[index]
      // 隐藏的提示框也有文本，核对用户实际看到的状态。
      assert.equal(await page.getByRole('status').innerText(), status)
      assert.ok(
        await page.getByText('Balance:', { exact: true }).isVisible(),
        'Expected the English balance label'
      )
      assert.ok(
        await page.locator('#balance').getByText(balance, { exact: true }).isVisible(),
        `Expected a balance of ${balance} CKB`
      )
      assert.deepEqual(await page.getByRole('cell').allInnerTexts(), hashes)
      assert.equal(
        await page.getByText('No Recent Activities', { exact: true }).isVisible(),
        hashes.length === 0
      )
      console.log(
        `${status} | ${balance} CKB | ${hashes.length} ${
          hashes.length === 1 ? 'transaction' : 'transactions'
        }`
      )
    }
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
}

check().finally(() => fs.rmSync(profile, { recursive: true, force: true }))
