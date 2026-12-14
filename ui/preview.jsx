import React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import i18n from 'utils/i18n'
import getConnectionStatus from 'utils/getConnectionStatus'
import { SyncStatus as Sync } from 'utils/enums'
import SyncStatus from 'components/SyncStatus'
import Balance from 'components/Balance'
import Table from 'widgets/Table'
import 'styles/theme.scss'

await i18n.changeLanguage('en')
const root = createRoot(document.getElementById('root'))

function Preview({ shannon, hashes, ...event }) {
  const status = { connectionStatus: getConnectionStatus(event), syncStatus: Sync.SyncNotStart }
  return (
    <section style={{ padding: 24 }}>
      <div role="status">
        <SyncStatus {...status} isLightClient />
      </div>
      <div id="balance">
        <Balance {...status} balance={shannon} />
      </div>
      <Table
        columns={[{ title: 'Transaction', dataIndex: 'hash' }]}
        dataSource={hashes.map(hash => ({ hash }))}
        noDataContent={i18n.t('overview.no-recent-activities')}
      />
    </section>
  )
}

window.renderSnapshot = frame => flushSync(() => root.render(<Preview {...frame} />))
