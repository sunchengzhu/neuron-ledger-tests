# neuron-ledger-tests

断开 Ledger 会让 Neuron 同步失败吗？切换钱包后，余额和交易记录来自哪个钱包？

从 [Ledger 用例](regression/ledger.test.js) 开始读。测试给 Ledger 钱包预置一笔 123 CKB 的本地收款，观察钱包保持为空。断开设备后，在节点在线和配置不可写两种条件下，分别切换钱包并查询余额、交易笔数和哈希。

## 快速运行

使用 Node.js 22、Yarn Classic 1.22 和 macOS 或 Linux。首次准备会下载 [Neuron v0.204.1](https://github.com/nervosnetwork/neuron/tree/v0.204.1) 到本地 `neuron/`，按产品的锁文件安装依赖。若 SQLite 需要本地编译，请保留安装脚本。

```sh
npm ci
npm run setup
npm test
```

| 命令 | 看什么 | v0.204.1 的结果 |
| --- | --- | --- |
| `npm test` | [Ledger](regression/ledger.test.js)、[启动](regression/startup.test.js)、[监控](regression/monitor.test.js) | 11 个场景，12 项通过 |
| `npm run ui` | [Playwright 验证 Electron 内的实际组件](ui/check.js) | 4 帧通过 |
| `npm run repro` | [子进程退出](repro/exit.test.js)、[备用端口](repro/port.test.js) | 5 项失败，1 项对照通过 |
| `npm run observe` | [两类 RPC 结果不一致时的状态与重启次数](observe/health.test.js) | 2 个观察场景 |

CI 只运行常规回归和界面检查。单独运行某一项可以用 `npm test -- -t NET-LC-01`。

## 为什么复现会报错

复现用例直接断言正确行为。旧版出现缺陷时，Jest 输出期望值与实际值并返回非零退出码。验证修复时用同一份测试指向已安装依赖的 Neuron 源码。

```sh
npm run repro -- -t NET-LC-09
NEURON_DIR=../neuron-fixed npm run repro
```

- **NET-LC-08** 可执行文件缺失、启动后立即退出、上线后异常退出，进程结束后应清除启动状态。断开超过缓冲期应显示同步失败，监控仍可重试。
- **NET-LC-09** 内置节点选中 9001 后，区块头和健康检查都应访问 9001。普通启动和监控重启在旧版仍请求 9000。用户主动忽略外部节点的路径作为正常对照。

## Playwright 检查了什么

`npm run ui` 首次运行会下载对应版本的 Electron。Linux 需要图形会话，可使用 `xvfb-run -a npm run ui`。

脚本重新执行 NET-LC-11 的配置不可写场景，把主进程采集的四组数据交给隔离的 Electron 窗口。Playwright 检查 Neuron 的 [SyncStatus、Balance 和 Table 组件](ui/preview.jsx) 实际显示的法语文本、余额、空态和交易哈希。

| 时刻 | 同步提示 | 余额 | 交易 |
| --- | --- | ---: | ---: |
| 观察钱包，缓冲期内 | Connexion | 0 CKB | 0 |
| 观察钱包，缓冲期后 | échec de la synchronisation | 0 CKB | 0 |
| 切到 Ledger | échec de la synchronisation | 123 CKB | 1 |
| 切回观察钱包 | échec de la synchronisation | 0 CKB | 0 |

测试使用真实的 Neuron 控制器、监控逻辑、Ledger CKB SDK 和内存 SQLite。外部 RPC、端口占用、子进程、HID 和时间可控。每次使用临时用户目录，无需实体 Ledger 或主网连接。界面检查回放主进程数据，完整钱包窗口的点击、真实 IPC 和链上扫描不在覆盖范围内。
