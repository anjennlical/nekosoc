import { Check } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { mutate, setPreferences, usePreferences, useWorkspace } from '../../data/store'
import { QUIZZES } from '../../domain/explanations/quizzes'
import { FIELD_LABEL, isFieldName, LAB_MAPPING, type LogicalField } from '../../domain/query-builder/fields'
import type { Preferences } from '../../domain/types'
import { NekoArt } from '../../mascot/Neko'
import { Button, Field } from '../../ui'
import { notify } from '../../ui/toasts'
import { HelpSettings } from '../onboarding/HelpSettings'
import page from '../page.module.css'
import { DataSettings } from './DataSettings'
import { Profiles } from './Profiles'
import styles from './settings.module.css'

const THEMES = [
  { value: 'strawberry', name: 'Strawberry Milk', hint: 'Rosa claro' },
  { value: 'midnight', name: 'Midnight Strawberry', hint: 'Ameixa e grafite' },
] as const

export function SettingsPage() {
  const preferences = usePreferences()
  const { hash } = useLocation()
  useEffect(() => {
    document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])

  return (
    <div className={`${page.page} ${styles.settings}`}>
      <header className={page.head}>
        <div>
          <h1>Configurações</h1>
          <p>Tudo vale na hora e fica salvo neste computador.</p>
        </div>
      </header>

      <Section title="Você">
        <Field label="Como a Neko deve te chamar" className={styles.name}>
          {(control) => (
            <input
              {...control}
              value={preferences.analystName}
              maxLength={40}
              onChange={(event) => setPreferences({ analystName: event.target.value })}
            />
          )}
        </Field>
      </Section>

      <Section title="Tema">
        <div role="radiogroup" aria-label="Tema" className={styles.themes}>
          {THEMES.map((theme) => {
            const checked = preferences.theme === theme.value
            return (
              <label key={theme.value} data-checked={checked}>
                <input
                  type="radio"
                  name="theme"
                  className="sr-only"
                  checked={checked}
                  onChange={() => setPreferences({ theme: theme.value })}
                />
                <span className={styles.swatch} data-theme={theme.value} aria-hidden="true">
                  <i />
                  <span>
                    <b />
                    <b />
                    <em />
                  </span>
                  <NekoArt mood="idle" pose="peek" />
                </span>
                <span className={styles.themeName}>
                  <span>
                    <strong>{theme.name}</strong>
                    {theme.hint}
                  </span>
                  {checked && <Check aria-hidden="true" />}
                </span>
              </label>
            )
          })}
        </div>
      </Section>

      <Section title="Estímulos na tela">
        <Switch
          field="motion"
          label="Reduzir animações"
          hint="A preferência do seu sistema também é respeitada."
          checked={preferences.motion === 'reduced'}
          onChange={(on) => setPreferences({ motion: on ? 'reduced' : 'system' })}
        />
        <Switch
          field="mascot"
          label="Mostrar a Neko"
          hint="Ela reage ao que você faz. Sem ela, nenhuma informação se perde."
          checked={preferences.mascot}
          onChange={(mascot) => setPreferences({ mascot })}
        />
        <Switch
          field="decorations"
          label="Mostrar decorações"
          hint="Nuvens, brilhos, corações e confetes."
          checked={preferences.decorations}
          onChange={(decorations) => setPreferences({ decorations })}
        />
        <Switch
          field="focusMode"
          label="Modo foco"
          hint="Esconde o menu, recolhe o playbook e tira a Neko e as decorações. Saia pelo botão no topo."
          checked={preferences.focusMode}
          onChange={(focusMode) => setPreferences({ focusMode })}
        />
      </Section>

      <Section title="Aprendizado e ajuda" id="ajuda">
        <HelpSettings />
        <Switch
          field="mentoring"
          label="Dicas da Neko"
          hint="Uma orientação curta na primeira vez de cada coisa. Nenhuma se repete."
          checked={preferences.mentoring}
          onChange={(mentoring) => setPreferences({ mentoring })}
        />
        <Switch
          field="learning"
          label="Modo aprendizado"
          hint="Perguntas de raciocínio e explicações técnicas durante a investigação. Não muda nenhuma sugestão."
          checked={preferences.learning}
          onChange={(learning) => setPreferences({ learning })}
        />
        <Concepts />
      </Section>

      <Section title="Campos do SIEM">
        <Mapping />
      </Section>

      <Section title="Modelos de relatório" id="modelos">
        <Profiles />
      </Section>

      <Section title="Seus dados" id="dados">
        <DataSettings />
      </Section>
    </div>
  )
}

/** Conceitos cuja última resposta não foi a adequada. Serve de lembrete, não de nota. */
function Concepts() {
  const { learning } = useWorkspace()
  const review = QUIZZES.filter(({ id }) => learning[id] && !learning[id].lastRight)
  const seen = Object.keys(learning).length
  if (seen === 0) return <p className="muted">Os conceitos para rever aparecem aqui depois das primeiras perguntas.</p>
  if (review.length === 0) return <p className="muted">Nenhum conceito para rever agora.</p>
  return (
    <div>
      <strong>Vale rever</strong>
      <ul className={styles.concepts}>
        {review.map((quiz) => (
          <li key={quiz.id}>
            <strong>{quiz.concept}</strong>
            <span>{quiz.options.find(({ value }) => value === quiz.correct)!.why}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Mapping() {
  const { fieldMapping } = useWorkspace()
  const setField = (field: LogicalField, name: string) =>
    mutate((data) => void (data.fieldMapping[field] = name.trim()))
  return (
    <>
      <p className="muted">
        Nome de cada campo nas consultas. Os iniciais seguem o laboratório do TryHackMe. Confira em um evento do seu
        SIEM.
      </p>
      <div className={styles.mapping}>
        {(Object.keys(FIELD_LABEL) as LogicalField[]).map((field) => (
          <Field
            key={field}
            label={FIELD_LABEL[field]}
            error={isFieldName(fieldMapping[field]) ? undefined : 'Use letras, números, ponto ou _.'}
          >
            {(control) => (
              <input
                {...control}
                className={`${control.className} mono`}
                spellCheck={false}
                maxLength={64}
                value={fieldMapping[field]}
                onChange={(event) => setField(field, event.target.value)}
              />
            )}
          </Field>
        ))}
      </div>
      <Button
        onClick={() => {
          mutate((data) => void (data.fieldMapping = { ...LAB_MAPPING }))
          notify('Nomes do laboratório restaurados.')
        }}
      >
        Restaurar nomes do laboratório
      </Button>
    </>
  )
}

const Section = ({ title, id, children }: { title: string; id?: string; children: ReactNode }) => (
  <section id={id} className={styles.section}>
    <h2>{title}</h2>
    <div>{children}</div>
  </section>
)

function Switch(props: {
  field: keyof Preferences
  label: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className={styles.switch}>
      <span>
        <strong>{props.label}</strong>
        <span id={`${props.field}-hint`}>{props.hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={props.label}
        aria-describedby={`${props.field}-hint`}
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
      />
    </label>
  )
}
