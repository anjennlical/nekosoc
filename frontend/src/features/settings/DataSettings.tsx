import { Download, FolderInput, HardDriveDownload, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { request } from '../../data/api'
import {
  describeCounts, downloadBackup, downloadBrowserCopy, importBackup, importLegacy, inspectBackup, MAX_BACKUP, migrateBrowser, parseBackup, readLegacy,
  type BackupInfo, type OnConflict,
} from '../../data/backup'
import { readText } from '../../data/files'
import { browserCopy, BROWSER_KEYS } from '../../data/repository'
import { restoreDemo, saveNow, startFresh } from '../../data/store'
import { moment } from '../../domain/dates'
import { Button, Collapse, Field, Segmented, ui } from '../../ui'
import { notify } from '../../ui/toasts'
import styles from './settings.module.css'

const KIND = { case: 'Uma investigação', shift: 'Um turno e seus casos', full: 'Histórico completo' }
const message = (error: unknown) => (error instanceof Error ? error.message : 'Não foi possível concluir.')

export function DataSettings() {
  const [folder, setFolder] = useState<{ folder: string; files: { name: string; size: number }[] }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [erasing, setErasing] = useState(false)
  const [old, setOld] = useState(0)

  const list = () => void request<typeof folder>('GET', '/backups').then(setFolder, () => {})
  useEffect(() => {
    list()
    readLegacy().then((found) => setOld(found?.waiting ?? 0), () => {})
  }, [])

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setError('')
    try {
      notify(await action())
      list()
    } catch (problem) {
      setError(message(problem))
    }
    setBusy(false)
  }

  return (
    <>
      <p className="muted">
        Tudo fica em um arquivo neste computador e nada é enviado para fora. O arquivo não é criptografado. Não
        registre dados reais de uma empresa sem autorização dela.
      </p>
      <div className={styles.buttons}>
        <Button variant="primary" onClick={() => void downloadBackup('full')}>
          <Download aria-hidden="true" /> Baixar backup completo
        </Button>
        <Button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await saveNow()
              return `Cópia criada: ${(await request<{ name: string }>('POST', '/backups')).name}`
            })
          }
        >
          <HardDriveDownload aria-hidden="true" /> Copiar o banco agora
        </Button>
      </div>
      <Restore onDone={list} />
      {folder && folder.files.length > 0 && (
        <details className={styles.copies}>
          <summary>
            {folder.files.length === 1 ? '1 cópia' : `${folder.files.length} cópias`} neste computador
          </summary>
          <p className="mono">{folder.folder}</p>
          <ul>
            {folder.files.slice(0, 20).map(({ name, size }) => (
              <li key={name}>
                <span className="mono">{name}</span> {Math.max(1, Math.round(size / 1024))} KB
              </li>
            ))}
          </ul>
        </details>
      )}
      {(browserCopy() || old > 0) && (
        <div className={styles.older}>
          <strong>Versões anteriores</strong>
          {browserCopy() && (
            <div className={styles.buttons}>
              <Button disabled={busy} onClick={() => void run(async () => describeCounts(await migrateBrowser()))}>
                <FolderInput aria-hidden="true" /> Trazer dados deste navegador
              </Button>
              <Button variant="quiet" onClick={downloadBrowserCopy}>Baixar a cópia original</Button>
            </div>
          )}
          {old > 0 && (
            <Button disabled={busy} onClick={() => void run(async () => {
              const counts = await importLegacy()
              setOld(0)
              return describeCounts(counts)
            })}>
              <FolderInput aria-hidden="true" /> Trazer {old === 1 ? '1 caso' : `${old} casos`} da versão 0.1
            </Button>
          )}
          <p className="muted">Os originais não são alterados. O que já existe aqui não é duplicado.</p>
        </div>
      )}
      {error && <p className={ui.error} role="alert">{error}</p>}
      <div className={styles.buttons}>
        <Button onClick={() => { restoreDemo(); notify('Demonstração restaurada. Seus casos continuam aqui.') }}>
          Restaurar a demonstração
        </Button>
        <Button variant="quiet" aria-expanded={erasing} onClick={() => setErasing(!erasing)}>
          <Trash2 aria-hidden="true" /> Apagar tudo
        </Button>
      </div>
      <Collapse open={erasing}>
        <Erase onDone={() => { setErasing(false); list() }} />
      </Collapse>
    </>
  )
}

function Restore({ onDone }: { onDone: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<{ backup: Record<string, unknown>; info: BackupInfo; name: string }>()
  const [onConflict, setOnConflict] = useState<OnConflict>('skip')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function choose(chosen?: File) {
    setFound(undefined)
    setError('')
    if (!chosen) return
    try {
      if (!/\.json$/i.test(chosen.name)) throw new Error('Escolha um arquivo .json gerado pelo NekoSOC.')
      await saveNow()
      const backup = parseBackup(await readText(chosen, MAX_BACKUP))
      setFound({ backup, info: await inspectBackup(backup), name: chosen.name })
    } catch (problem) {
      setError(message(problem))
    }
  }

  const conflicts = found ? [...found.info.cases.conflicts, ...found.info.shifts.conflicts, ...found.info.notebook.conflicts] : []
  return (
    <>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Arquivo de backup" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }} />
      <Button onClick={() => file.current?.click()}>
        <Upload aria-hidden="true" /> Restaurar um backup
      </Button>
      {error && <p className={ui.error} role="alert">{error}</p>}
      {found && (
        <div className={styles.restore}>
          <p>
            <strong>{KIND[found.info.kind]}</strong>, gerado em {moment(found.info.exportedAt).toLowerCase()}: casos {found.info.cases.total}, turnos {found.info.shifts.total}, notas {found.info.notebook.total}.
          </p>
          {conflicts.length > 0 && (
            <>
              <p>
                {conflicts.length === 1 ? '1 item já existe' : `${conflicts.length} itens já existem`} aqui: {conflicts.slice(0, 5).join(', ')}{conflicts.length > 5 && ' e outros'}.
              </p>
              <Segmented
                label="O que fazer com os itens que já existem"
                value={onConflict}
                onChange={setOnConflict}
                options={[
                  { value: 'skip', label: 'Manter os meus' },
                  { value: 'copy', label: 'Guardar os dois' },
                  { value: 'replace', label: 'Substituir' },
                ]}
              />
              {onConflict === 'replace' && <p className={ui.error}>Substituir troca os itens daqui pelos do arquivo. Uma cópia do banco é feita antes.</p>}
            </>
          )}
          <div className={styles.buttons}>
            <Button
              variant="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  notify(describeCounts(await importBackup(found.backup, onConflict)))
                  setFound(undefined)
                  onDone()
                } catch (problem) {
                  setError(message(problem))
                }
                setBusy(false)
              }}
            >
              Restaurar
            </Button>
            <Button onClick={() => setFound(undefined)}>Cancelar</Button>
          </div>
        </div>
      )}
    </>
  )
}

const PHRASE = 'EXCLUIR TUDO'

function Erase({ onDone }: { onDone: () => void }) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  async function erase() {
    try {
      await saveNow()
      await request('POST', '/erase', { confirm: typed })
      BROWSER_KEYS.forEach((key) => localStorage.removeItem(key))
      await startFresh()
      notify('Dados apagados.')
      setTyped('')
      onDone()
    } catch (problem) {
      setError(message(problem))
    }
  }
  return (
    <div className={styles.restore}>
      <p>
        Apaga casos, turnos, notas, modelos, as cópias automáticas e os dados antigos deste navegador. Não dá para
        desfazer. Backups que você baixou e o banco da versão 0.1 continuam onde estão.
      </p>
      <Field label={`Digite ${PHRASE} para confirmar`} error={error || undefined}>
        {(control) => <input {...control} autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />}
      </Field>
      <Button disabled={typed !== PHRASE} onClick={() => void erase()}>
        <Trash2 aria-hidden="true" /> Apagar tudo
      </Button>
    </div>
  )
}
