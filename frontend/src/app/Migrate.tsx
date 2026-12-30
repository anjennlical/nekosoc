import { useState } from 'react'
import { describeCounts, downloadBrowserCopy, migrateBrowser } from '../data/backup'
import { startFresh } from '../data/store'
import { Button, Empty, ui } from '../ui'
import { notify } from '../ui/toasts'
import styles from './shell.module.css'

/** Primeira abertura desta versão com casos de uma anterior. Nada é convertido sem a cópia. */
export function Migrate() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function migrate() {
    setBusy(true)
    downloadBrowserCopy()
    try {
      notify(describeCounts(await migrateBrowser()))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Não foi possível migrar.')
      setBusy(false)
    }
  }
  return (
    <Empty
      mood="idle"
      title="Seus casos vão mudar de casa"
      action={
        <div className={styles.migrate}>
          <Button variant="primary" disabled={busy} onClick={() => void migrate()}>
            Baixar cópia e migrar
          </Button>
          <Button onClick={downloadBrowserCopy}>Baixar só a cópia</Button>
          <Button variant="quiet" disabled={busy} onClick={() => void startFresh()}>
            Começar sem migrar
          </Button>
          {error && <p className={ui.error} role="alert">{error}</p>}
        </div>
      }
    >
      Eles estavam só neste navegador. Agora ficam em um banco no seu computador. Antes de converter, eu baixo uma
      cópia do original, e os dados do navegador continuam onde estão.
    </Empty>
  )
}
