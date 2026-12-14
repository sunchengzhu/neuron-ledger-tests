const fs = require('node:fs')
const { EventEmitter } = require('node:events')

const DEFAULT = 'http://127.0.0.1:9000'
const FALLBACK = 'http://127.0.0.1:9001'

// 只替换端口、进程及网络 I/O。实际监听地址由 Neuron 写入的 TOML 决定。
function fakeNode() {
  const rpc = {
    busy: new Set(),
    ports: [],
    launches: [],
    requests: [],
    denied: [],
    exits: [],
    height: 0,
    info: 'ok',
    headers: 'ok',
    calls(method, since = 0) {
      return this.requests.filter(r => r.method === method && r.at >= since)
    },
  }
  jest.doMock('net', () => ({
    ...jest.requireActual('net'),
    Socket: class extends EventEmitter {
      setTimeout() {}
      end() {}
      destroy() {}
      connect(port, host, connected) {
        rpc.ports.push(port)
        if (rpc.busy.has(port)) connected()
        else this.emit('error')
      }
    },
  }))

  const write = fs.writeFileSync
  jest.spyOn(fs, 'writeFileSync').mockImplementation((file, ...args) => {
    if (rpc.readOnly && String(file).endsWith('ckb_light.toml')) {
      rpc.denied.push(Date.now())
      throw new Error('EACCES: ckb_light.toml')
    }
    return write(file, ...args)
  })
  jest.spyOn(fs, 'createWriteStream').mockReturnValue({ write() {} })

  function spawn(binary, args) {
    const config = args[args.indexOf('--config-file') + 1]
    const address = fs.readFileSync(config, 'utf8').match(/listen_address = "([^"]+)"/)[1]
    const url = 'http://' + address
    rpc.launches.push({ url, binary, at: Date.now() })
    const child = new EventEmitter()
    function exit(code) {
      rpc.listening = undefined
      rpc.exits.push(Date.now())
      child.emit('exit', code)
      child.emit('close', code)
    }
    child.kill = () => exit(0)
    rpc.crash = () => exit(42)
    if (rpc.startError === 'missing') {
      setTimeout(() => {
        child.emit('error', new Error('ENOENT'))
        rpc.exits.push(Date.now())
        child.emit('close', -2)
      }, 10)
    } else if (rpc.startError === 'crash') setTimeout(rpc.crash, 10)
    else rpc.listening = url
    rpc.onLaunch?.()
    return child
  }
  jest.doMock('child_process', () => ({
    ...jest.requireActual('child_process'),
    spawn,
    fork() {
      throw new Error('Unexpected worker')
    },
  }))

  global.fetch = async (url, options) => {
    const { id, method } = JSON.parse(options.body)
    const call = { method, url: String(url), at: Date.now() }
    rpc.requests.push(call)
    if (call.url !== rpc.listening && !(rpc.external && call.url === DEFAULT))
      throw new Error('No node at ' + url)
    let result
    if (method === 'local_node_info') {
      if (rpc.info === 'pending') return new Promise(() => {})
      if (rpc.info === 'error') throw new Error('No node info')
      result = { version: 'test', protocols: [] }
    } else if (method === 'get_tip_header') {
      if (rpc.headers === 'error') throw new Error('No header')
      if (!rpc.height || rpc.headers !== 'fixed') rpc.height++
      result = { number: '0x' + rpc.height.toString(16) }
    } else throw new Error('Unexpected RPC ' + method)
    call.ok = true
    return { json: async () => ({ id, jsonrpc: '2.0', result }) }
  }
  return rpc
}

module.exports = { fakeNode, DEFAULT, FALLBACK }
