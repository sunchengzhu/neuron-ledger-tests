const paymentHash = '0x' + 'ab'.repeat(32)

async function walletDB(app) {
  const init = require('wallet/src/database/chain/ormconfig').default
  await init(app.networks.getCurrent().genesisHash)
  const db = require('wallet/src/database/chain/connection').getConnection('light')
  expect(db.options.database).toBe(':memory:')
  await db.synchronize(true)
  return db.manager
}

async function watchWallet() {
  const { hd } = require('@ckb-lumos/lumos')
  const service = require('wallet/src/services/wallets').default.getInstance()
  const wallet = service.create({
    id: '',
    name: 'Watch only',
    keystore: hd.Keystore.createEmpty(),
    extendedKey: '0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798' + '22'.repeat(32),
  })
  await wallet.checkAndGenerateAddresses(true, 4, 4)
  return wallet
}

// 只给指定钱包写入一笔已确认、未花费的收款。
async function savePayment(db, wallet, ckb) {
  const Transaction = require('wallet/src/database/chain/entities/transaction').default
  const Output = require('wallet/src/database/chain/entities/output').default
  const { TransactionStatus } = require('wallet/src/models/chain/transaction')
  const { OutputStatus } = require('wallet/src/models/chain/output')
  const scripts = require('wallet/src/models/system-script-info').default
  const [address] = await wallet.getAllAddresses()
  const lock = scripts.generateSecpScript(address.blake160)
  const transaction = await db.save(
    db.create(Transaction, {
      hash: paymentHash,
      blockNumber: '1',
      blockHash: '0x' + 'dd'.repeat(32),
      version: '0x0',
      witnesses: [],
      status: TransactionStatus.Success,
      confirmed: true,
    })
  )
  await db.save(
    db.create(Output, {
      transaction,
      outPointTxHash: paymentHash,
      outPointIndex: '0',
      capacity: String(BigInt(ckb) * 100000000n),
      hasData: false,
      status: OutputStatus.Live,
      lockArgs: lock.args,
      lockCodeHash: lock.codeHash,
      lockHashType: lock.hashType,
      lockHash: lock.computeHash(),
    })
  )
}

function result(response) {
  const { ResponseCode } = require('wallet/src/utils/const')
  expect(response.status).toBe(ResponseCode.Success)
  return response.result
}

async function select(wallet) {
  const Wallets = require('wallet/src/controllers/wallets').default
  result(await new Wallets().activate(wallet.id))
}

// 通过当前钱包 ID 查余额与历史，避免切换失败时仍然查到预期钱包。
async function currentWallet() {
  const Wallets = require('wallet/src/controllers/wallets').default
  const History = require('wallet/src/controllers/transactions').default
  const wallets = new Wallets()
  const { id } = result(wallets.getCurrent())
  const addresses = result(await wallets.getAllAddresses(id))
  expect(addresses.length).toBeGreaterThan(0)
  const history = result(await new History().getAll({ walletID: id, pageNo: 1, pageSize: 15, keywords: '' }))
  return {
    id,
    shannon: String(addresses.reduce((sum, a) => sum + BigInt(a.balance), 0n)),
    count: history.totalCount,
    hashes: history.items.map(tx => tx.hash),
  }
}

module.exports = { walletDB, watchWallet, savePayment, paymentHash, select, currentWallet }
