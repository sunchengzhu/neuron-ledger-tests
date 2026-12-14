process.env.NODE_ENV = 'test'
delete process.env.fileBasePath

const path = require('node:path')
const root = path.resolve(process.env.NEURON_DIR || 'neuron')
const wallet = path.join(root, 'packages/neuron-wallet')
const ui = path.join(root, 'packages/neuron-ui')
const [suite, ...args] = process.argv.slice(2)

// 复用目标版本的依赖、装饰器和环境变量，不再安装第二套测试框架。
const config = {
  rootDir: __dirname,
  roots: [path.join(__dirname, suite)],
  testMatch: ['**/*.test.js'],
  testEnvironment: 'node',
  testTimeout: 30000,
  resetModules: true,
  setupFiles: [path.join(wallet, 'tests/setup.ts')],
  modulePaths: [wallet, root, ui].map(dir => path.join(dir, 'node_modules')),
  moduleNameMapper: {
    '^src/(.*)$': wallet + '/src/$1',
    '^wallet/(.*)$': wallet + '/$1',
    '^ui/(.*)$': ui + '/src/$1',
  },
  transform: {
    '^.+\\.tsx?$': [
      require.resolve('ts-jest', { paths: [wallet] }),
      {
        tsconfig: wallet + '/tsconfig.json',
        diagnostics: false,
      },
    ],
  },
}
require(root + '/node_modules/jest').run([
  '--config',
  JSON.stringify(config),
  '--runInBand',
  '--verbose',
  ...args,
])
