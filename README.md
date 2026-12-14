# Neuron 轻客户端与 Ledger 钱包测试

这个项目测试 Neuron 主网轻客户端在断线后能否自动恢复，以及断开 Ledger 后切换钱包时，余额和交易记录是否属于当前钱包。

复现基准为 [Neuron v0.204.1](https://github.com/nervosnetwork/neuron/tree/v0.204.1)，界面语言为英语。测试直接调用钱包源码，使用临时钱包和内存数据库，模拟节点进程、RPC 和 Ledger 设备。无需连接主网或实体设备。

## 快速开始

在 macOS 或 Linux 上准备好 Git、Node.js 22 和 Yarn Classic 1.22，然后运行以下命令。

```sh
git clone https://github.com/sunchengzhu/neuron-ledger-tests.git
cd neuron-ledger-tests
npm ci
npm run setup
npm test
```

`npm run setup` 只需执行一次。它会把 Neuron 下载到 `neuron/` 并安装依赖。

`npm test` 检查 [Ledger 钱包](regression/ledger.test.js)、[节点启动](regression/startup.test.js)和[断线恢复](regression/monitor.test.js)。在 v0.204.1 上，**12 项回归测试应全部通过**。

## 复现同步失败和余额为零

```sh
npm run ui
```

[Ledger 测试](regression/ledger.test.js) 分别控制设备连接和节点启动。节点正常时，断开 Ledger 后轻客户端仍能读取新区块头。界面用例通过禁止写入轻客户端配置文件，让节点启动失败。

测试只给 Ledger 钱包预置一笔 123 CKB 的收款，观察钱包没有交易。[Playwright](ui/check.js) 在隔离的 Electron 窗口中回放主进程采集的数据，检查 [Neuron 界面组件](ui/preview.jsx) 的显示结果。

| 操作 | 英文同步提示 | 余额 | 交易记录 |
| --- | --- | ---: | --- |
| 选择观察钱包，断开 Ledger | Connecting | 0 CKB | No Recent Activities |
| 等待连接缓冲期结束 | Synchronization failed | 0 CKB | No Recent Activities |
| 切到 Ledger 钱包 | Synchronization failed | 123 CKB | 1 笔收款 |
| 切回观察钱包 | Synchronization failed | 0 CKB | No Recent Activities |

**界面显示 `Synchronization failed` 时，这项测试仍应通过。** 因为节点启动失败是测试设置的条件，预期结果是切换钱包后同步提示保持不变，余额和交易记录随当前钱包变化。

该用例未覆盖链上扫描或完整钱包窗口中的点击操作。首次运行会下载 Electron。Linux 无图形会话时可用 `xvfb-run -a npm run ui`。

## 复现两个已知缺陷

```sh
npm run repro
```

这组用例按修复后的预期行为编写。在 v0.204.1 上会有 **5 项失败、1 项通过**，命令返回非零退出码。

| 缺陷 | v0.204.1 的表现 | 修复后应有的行为 |
| --- | --- | --- |
| [NET-LC-08 进程状态](repro/exit.test.js)（3 项失败） | 程序文件缺失或进程退出后，钱包仍标记节点已启动，显示 `Connecting` | 清除启动标记并保留重试。缓冲期结束后仍未连接时显示 `Synchronization failed` |
| [NET-LC-09 备用端口](repro/port.test.js)（2 项失败） | 普通启动或监控重启时，节点改用 9001，钱包仍请求 9000 | 区块头查询和健康检查都改用 9001，避免反复重启正常节点 |

通过的那一项是 NET-LC-09 的对照用例。用户主动忽略外部节点后，旧版已经能正确使用 9001。

## 验证修复

将 `NEURON_DIR` 指向已安装依赖的 Neuron 源码目录。可以先只验证一个缺陷，再跑全组复现和常规回归。

```sh
export NEURON_DIR=../neuron-fixed
npm run repro -- -t NET-LC-09
npm run repro
npm test
```

两个缺陷都修复后，6 项复现测试应全部通过。需要排查重启原因时，运行 [`npm run observe`](observe/health.test.js) 查看节点信息查询失败时的连接状态、区块高度和重启次数。

[GitHub Actions](.github/workflows/regression.yml) 只运行 `npm test` 和 `npm run ui`。缺陷复现和行为观察按需手动运行。
