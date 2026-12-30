import { Eye, EyeOff, Moon, Sun } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import {
  loadWorkspace,
  setPreferences,
  useLoadState,
  usePreferences,
} from '../data/store'
import { setBaseMood, watchActivity } from '../mascot/mood'
import { Mentor } from '../features/onboarding/Mentor'
import { TUTORIAL_ID } from '../features/onboarding/scenario'
import { Button, Empty, IconButton, SaveIndicator, Skeleton, Toasts } from '../ui'
import { Migrate } from './Migrate'
import { QuickSearch } from './QuickSearch'
import styles from './shell.module.css'
import { Sidebar } from './Sidebar'

export function Shell() {
  const preferences = usePreferences()
  const state = useLoadState()
  const outlet = useOutlet()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  // Abas do mesmo caso não refazem a transição da página inteira.
  const page = pathname.split('/').slice(0, 3).join('/')
  const pageKey = page.startsWith('/caderno') ? '/caderno' : page

  useEffect(() => watchActivity(), [])
  useEffect(() => {
    setBaseMood('idle')
    main.current?.scrollTo(0, 0)
  }, [pageKey])

  // No tutorial, a atenção fica no caso e na Neko.
  const training = page === `/investigacoes/${TUTORIAL_ID}` || page === '/conclusao'
  const midnight = preferences.theme === 'midnight'
  return (
    <div className={styles.shell} data-focus={preferences.focusMode}>
      <a className={styles.skip} href="#conteudo">
        Ir para o conteúdo
      </a>
      {!preferences.focusMode && !training && <Sidebar />}
      <div className={styles.column}>
        <header className={styles.topbar}>
          <QuickSearch />
          <SaveIndicator />
          <div className={styles.topActions}>
            <Button
              variant="quiet"
              data-tour="focus"
              aria-pressed={preferences.focusMode}
              onClick={() => setPreferences({ focusMode: !preferences.focusMode })}
            >
              {preferences.focusMode ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {preferences.focusMode ? 'Sair do foco' : 'Modo foco'}
            </Button>
            <IconButton
              label={midnight ? 'Usar o tema Strawberry Milk' : 'Usar o tema Midnight Strawberry'}
              onClick={() => setPreferences({ theme: midnight ? 'strawberry' : 'midnight' })}
            >
              {midnight ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </IconButton>
          </div>
        </header>
        <main id="conteudo" ref={main} tabIndex={-1} className={styles.main} aria-busy={state === 'loading'}>
          {state === 'loading' && <PageSkeleton />}
          {state === 'error' && <LoadProblem />}
          {state === 'migrate' && <Migrate />}
          {state === 'ready' && (
            <AnimatePresence mode="wait">
              <motion.div
                key={pageKey}
                className={styles.page}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              >
                {outlet}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>
      <Mentor />
      <Toasts />
    </div>
  )
}

const PageSkeleton = () => (
  <div className={styles.skeleton} role="status" aria-label="Carregando">
    <Skeleton width={260} height={30} />
    <Skeleton width={360} />
    <Skeleton height={120} />
    <Skeleton height={64} />
    <Skeleton height={64} />
    <Skeleton width="70%" height={64} />
  </div>
)

const LoadProblem = () => (
  <Empty
    mood="alert"
    title="Não consegui abrir seus dados"
    action={
      <Button variant="primary" onClick={() => void loadWorkspace()}>
        Tentar de novo
      </Button>
    }
  >
    Confira se a janela do start.bat continua aberta e tente de novo. Seus casos continuam no banco deste
    computador.
  </Empty>
)
