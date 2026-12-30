import { AnimatePresence, MotionConfig } from 'motion/react'
import { useEffect, useLayoutEffect } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { loadWorkspace, useLoadState, usePreferences } from '../data/store'
import { CasesPage, NewCasePage } from '../features/cases/CasesPage'
import { IndicatorsPage } from '../features/indicators/Indicators'
import { JournalPage } from '../features/journal/JournalPage'
import { NotebookPage } from '../features/notebook/NotebookPage'
import { Finale } from '../features/onboarding/Finale'
import { LearnPage } from '../features/onboarding/LearnPage'
import { Onboarding } from '../features/onboarding/Onboarding'
import { Tour } from '../features/onboarding/Tour'
import { PlaybooksPage } from '../features/playbooks/PlaybooksPage'
import { ReportsPage } from '../features/reports/ReportsPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { ShiftPage } from '../features/shift/ShiftPage'
import { WorkspacePage } from '../features/workspace/Workspace'
import { Empty, ui } from '../ui'
import { Shell } from './Shell'

export function App() {
  const { theme, motion, onboarding } = usePreferences()
  const state = useLoadState()
  const welcome = onboarding.screen !== 'done'
  useEffect(() => void loadWorkspace(), [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.motion = motion
  }, [theme, motion])

  return (
    <MotionConfig reducedMotion={motion === 'reduced' ? 'always' : 'user'}>
      <AnimatePresence>{welcome && state === 'ready' && <Onboarding key="onboarding" />}</AnimatePresence>
      {!welcome && state === 'ready' && <Tour />}
      {/* Na primeira abertura, o app espera a introdução em silêncio, sem mostrar a tela atrás dela. */}
      {(!welcome || state === 'error' || state === 'migrate') && <Routes>
        <Route element={<Shell />}>
          <Route index element={<ShiftPage />} />
          <Route path="diario/:shiftId?" element={<JournalPage />} />
          <Route path="investigacoes" element={<CasesPage />} />
          <Route path="investigacoes/nova" element={<NewCasePage />} />
          <Route path="investigacoes/:id/:tab?" element={<WorkspacePage />} />
          <Route path="indicadores" element={<IndicatorsPage />} />
          <Route path="playbooks" element={<PlaybooksPage />} />
          <Route path="caderno/:noteId?" element={<NotebookPage />} />
          <Route path="relatorios" element={<ReportsPage />} />
          <Route path="aprender" element={<LearnPage />} />
          <Route path="conclusao" element={<Finale />} />
          <Route path="configuracoes" element={<SettingsPage />} />
          <Route
            path="*"
            element={
              <Empty
                mood="searching"
                title="Esta página não existe"
                action={
                  <Link className={ui.button} to="/">
                    Voltar ao meu turno
                  </Link>
                }
              >
                Confira o endereço ou use o menu.
              </Empty>
            }
          />
        </Route>
      </Routes>}
    </MotionConfig>
  )
}
