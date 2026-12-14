// Neuron 自带测试的公开向量。只有 HID 传输层是模拟的，派生与导入走真实 SDK。
const publicKey =
  '04d061e9c5891f579fd548cfd22ff29f5c642714cc7e7a9215f0071ef5a5723f691757b28e31be71f09f24673eed52348e58d53bcfd26f4d96ec6bf1489eab429d'

async function importLedger() {
  const { open } = require('@ledgerhq/hw-transport-node-hid')
  const { ledgerNanoS } = require('wallet/tests/mock/hardware')
  const hardware = require('wallet/src/services/hardware').default.getInstance()
  const Wallets = require('wallet/src/controllers/wallets').default
  const close = jest.fn()
  const send = jest.fn(async (cla, ins, p1, p2, data) => {
    if (close.mock.calls.length) throw new Error('Ledger disconnected')
    expect([cla, p1, p2]).toEqual([0x80, 0, 0])
    if (ins === 0) return Buffer.from('0004009000', 'hex') // 版本 0.4.0
    if (ins === 9) return Buffer.from('74657374009000', 'hex') // 构建号
    if (ins !== 4) throw new Error('Unexpected Ledger command ' + ins)
    expect(data.toString('hex')).toBe('038000002c8000013580000000') // m/44'/309'/0'
    return Buffer.from('41' + publicKey + '20' + '11'.repeat(32) + '9000', 'hex')
  })
  open.mockResolvedValueOnce({ decorateAppAPIMethods() {}, send, close })
  const device = await hardware.initHardware(ledgerNanoS)
  await device.connect()
  const key = await device.getExtendedPublicKey()
  const { result: wallet } = await new Wallets().importHardwareWallet({ ...key, walletName: 'Ledger' })
  await wallet.checkAndGenerateAddresses()
  expect(wallet.isHardware()).toBe(true)
  expect((await wallet.getAllAddresses())[0].address).toMatch(/^ckb1/)
  await expect(device.getAppVersion()).resolves.toBe('0.4.0')
  return {
    wallet,
    async disconnect() {
      await device.disconnect()
      expect(device.isConnected).toBe(false)
      expect(close).toHaveBeenCalledTimes(1)
      await expect(device.getAppVersion()).rejects.toThrow('Ledger disconnected')
      send.mockClear()
    },
    expectNoAccess() {
      expect(open).toHaveBeenCalledTimes(1)
      expect(send).not.toHaveBeenCalled()
    },
  }
}

module.exports = { importLedger }
