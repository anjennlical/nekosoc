import { BookOpen, Compass, Play, RotateCcw, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { setPreferences, usePreferences, useWorkspace } from '../../data/store'
import { Button, Segmented } from '../../ui'
import { notify } from '../../ui/toasts'
import styles from './help.module.css'
import { startTour, TOUR } from './steps'
import { isFinished, openTutorial, setOnboarding, STEPS } from './tutorial'
import { applyUsage, USAGE, USAGES } from './usage'

const SHORT = { learning: 'Aprendendo', labs: 'Laboratórios', work: 'Trabalho' }

/** Perfil de uso e tudo o que ensina a usar o app. Nada aqui apaga investigações. */
export function HelpSettings() {
  const { onboarding, usage } = usePreferences()
  const { tutorial } = useWorkspace()
  const navigate = useNavigate()
  const finished = isFinished(onboarding)
  const going = tutorial && !finished
  const tourPaused = !onboarding.tourDone && onboarding.tourStep > 0

  return (
    <div className={styles.help}>
      <div className={styles.usage}>
        <strong>Como você usa o NekoSOC</strong>
        <Segmented
          label="Como você usa o NekoSOC"
          value={usage ?? ''}
          onChange={(next) => {
            const chosen = USAGES.find((id) => id === next)
            if (!chosen) return
            applyUsage(chosen)
            notify('Preferências ajustadas. Seus casos não mudaram.')
          }}
          options={USAGES.map((id) => ({ value: id as string, label: SHORT[id] }))}
        />
        <p className="muted">{usage ? `${USAGE[usage].changes.join(', ')}. Vale para os próximos casos.` : 'Escolher um perfil ajusta as opções abaixo de uma vez.'}</p>
      </div>
      <Row
        title="Minha primeira investigação"
        text={
          going
            ? `Você parou na etapa ${onboarding.tutorialStep + 1} de ${STEPS.length}.`
            : 'Um caso fictício de phishing, separado dos seus.'
        }
      >
        {going && (
          <Button variant="primary" onClick={() => void navigate(openTutorial())}>
            <Play aria-hidden="true" /> Continuar
          </Button>
        )}
        <Button onClick={() => void navigate(openTutorial(true))}>
          {going || finished ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />}
          {going || finished ? 'Reiniciar tutorial' : 'Começar tutorial'}
        </Button>
      </Row>
      <Row title="Tour pelo workspace" text={tourPaused ? `Pausado na parada ${onboarding.tourStep + 1} de ${TOUR.length}.` : 'Onze paradas rápidas pelas telas.'}>
        <Button onClick={() => void navigate(startTour())}>
          <Compass aria-hidden="true" /> {tourPaused ? 'Continuar tour' : onboarding.tourDone ? 'Rever tour' : 'Fazer o tour'}
        </Button>
      </Row>
      <Row title="Conceitos SOC" text="Indicadores, perguntas e playbooks em pequenas doses.">
        <Button onClick={() => void navigate('/aprender')}>
          <BookOpen aria-hidden="true" /> Abrir
        </Button>
      </Row>
      <Row title="Introdução e dicas" text="Rever a abertura ou deixar as dicas aparecerem de novo.">
        <Button onClick={() => setOnboarding({ screen: 'opening' })}>
          <Sparkles aria-hidden="true" /> Rever a abertura
        </Button>
        <Button
          variant="quiet"
          disabled={onboarding.tips.length === 0}
          onClick={() => {
            setPreferences({ mentoring: true })
            setOnboarding({ tips: [] })
            notify('As dicas voltam a aparecer, uma vez cada.')
          }}
        >
          Mostrar dicas de novo
        </Button>
      </Row>
    </div>
  )
}

const Row = (props: { title: string; text: string; children: React.ReactNode }) => (
  <div className={styles.row}>
    <div>
      <strong>{props.title}</strong>
      <p>{props.text}</p>
    </div>
    <div>{props.children}</div>
  </div>
)
