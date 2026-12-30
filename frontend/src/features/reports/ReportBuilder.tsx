import {
  Braces, CircleAlert, CircleCheck, Copy, Download, Eye, FileCode, FileText, GitCompareArrows, Languages, ListTree, PencilLine, Printer,
  RefreshCw, RotateCcw, Save, Sparkles, UserPen, VenetianMask,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  chooseProfile, decide, editCase, editSection, finalizeReport, justify, keepSection, regenerateSection, reopenCase, reportOptions,
} from '../../data/actions'
import { downloadBackup } from '../../data/backup'
import { exportPdf, fileName, saveFile } from '../../data/files'
import { mentor } from '../../data/mentor'
import { useWorkspace } from '../../data/store'
import { moment } from '../../domain/dates'
import { isObservation } from '../../domain/entities/extract'
import { evaluate, type Evaluation } from '../../domain/investigation-engine/evaluate'
import { reviewCase } from '../../domain/investigation-engine/review'
import { CLASSIFICATION, ESCALATION, ESCALATION_SUGGESTION, SUGGESTION } from '../../domain/labels'
import { anonymize } from '../../domain/privacy'
import { currentDecision, evidenceCode, type DecisionKind, type ReportField } from '../../domain/report'
import { buildDocument, isDraft, REPORT_WORDS, toMarkdown, toStructured, toText, type Block } from '../../domain/reports/document'
import { BUILTIN_PROFILES, getProfile, SECTION_LIBRARY, sectionTitle } from '../../domain/reports/profiles'
import { compareTexts, reportSections, type ReportOptions, type SectionState } from '../../domain/reports/state'
import { getPolicy } from '../../domain/rules/escalation'
import type { Investigation, Report } from '../../domain/types'
import { Button, Collapse, Field, Menu, Segmented, Tag, ui, type MenuItem } from '../../ui'
import { Confetti } from '../../ui/Confetti'
import { KindTag } from '../../ui/tags'
import { copyText, notify } from '../../ui/toasts'
import { isTraining } from '../onboarding/scenario'
import { ReviewPoints } from '../workspace/ReviewPoints'
import { Remediation } from './Remediation'
import { Trace } from './Trace'
import styles from './report.module.css'

const fieldId = (caseId: string, field: ReportField) => `report-${caseId}-${field}`

export function ReportBuilder({ item }: { item: Investigation }) {
  const [view, setView] = useState<'edit' | 'preview'>(item.report.finalizedAt ? 'preview' : 'edit')
  const [reviewing, setReviewing] = useState(false)
  const [celebrating, setCelebrating] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const endCelebration = useCallback(() => setCelebrating(false), [])
  const { profiles } = useWorkspace()
  const { report } = item
  const { language } = report
  const finalized = report.finalizedAt !== null
  const result = useMemo(() => evaluate(item), [item])
  const options: ReportOptions = useMemo(() => ({ ...reportOptions(item), result }), [item, result, profiles])
  const sections = useMemo(() => reportSections(item, language, options), [item, language, options])
  const context = { profile: options.profile, sections }
  const points = reviewCase(item, result, context)
  const missing = sections.filter(({ text }) => !text.trim())
  const edit = (recipe: (draft: Report) => void) => editCase(item.id, (draft) => recipe(draft.report))

  useEffect(() => {
    if (!finalized && !isTraining(item.id)) mentor('report')
  }, [finalized, item.id])

  function jumpTo(field: ReportField) {
    // O campo só existe depois da troca para a edição.
    flushSync(() => setView('edit'))
    const target = document.getElementById(fieldId(item.id, field))
    target?.scrollIntoView({ block: 'center' })
    ;(target?.querySelector<HTMLElement>('input') ?? target)?.focus()
  }

  return (
    <div className={styles.builder} ref={top} data-tour="report">
      {celebrating && <Confetti onDone={endCelebration} />}
      <div className={styles.bar}>
        <Segmented
          label="Modo do relatório"
          value={view}
          onChange={setView}
          options={[
            { value: 'edit', label: 'Editar', icon: <PencilLine aria-hidden="true" /> },
            { value: 'preview', label: 'Pré-visualizar', icon: <Eye aria-hidden="true" /> },
          ]}
        />
        <span className={styles.language} data-tour="report-language">
          <Languages aria-hidden="true" />
          <Segmented
            label="Idioma do relatório"
            value={language}
            onChange={(next) => edit((draft) => void (draft.language = next))}
            options={[
              { value: 'pt', label: 'Português' },
              { value: 'en', label: 'English' },
            ]}
          />
        </span>
        <span className={styles.export}>
          <Button onClick={() => void copyText(toText(buildDocument(item, language, options)), 'Relatório copiado.')}>
            <Copy aria-hidden="true" /> Copiar tudo
          </Button>
          <ExportMenu item={item} options={options} />
        </span>
      </div>
      <div className={styles.profile}>
        <Field label="Modelo do relatório" hint={options.profile.description}>
          {(control) => (
            <select
              {...control}
              disabled={finalized}
              value={options.profile.id}
              onChange={(event) => chooseProfile(item.id, getProfile(event.target.value, profiles))}
            >
              {[...BUILTIN_PROFILES, ...profiles].map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
        </Field>
        <p className="muted">
          Versão {options.profile.version}, política {getPolicy(options.profile.policyId).title}.{' '}
          <Link to="/configuracoes#modelos">Ajustar modelos</Link>
        </p>
      </div>

      {finalized && (
        <motion.div className={styles.finalized} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <CircleCheck aria-hidden="true" />
          <span>
            <strong>Investigação concluída.</strong> {moment(report.finalizedAt!)}
          </span>
          <Button variant="quiet" onClick={() => reopenCase(item.id)}>
            <RotateCcw aria-hidden="true" /> Reabrir
          </Button>
        </motion.div>
      )}

      {view === 'preview' ? (
        <>
          <Preview item={item} options={options} />
          {finalized && <Snapshot item={item} />}
        </>
      ) : (
        <EditFields item={item} sections={sections} options={options} result={result} disabled={finalized} edit={edit} />
      )}

      {!finalized && (
        <footer className={styles.footer}>
          <span className={styles.completeness} data-ok={points.length === 0}>
            {points.length === 0 ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
            {points.length === 0
              ? 'Nenhum ponto em aberto'
              : `${points.length === 1 ? '1 ponto' : `${points.length} pontos`} para revisar${missing.length > 0 ? `, ${missing.length === 1 ? '1 seção vazia' : `${missing.length} seções vazias`}` : ''}`}
          </span>
          <Button variant={reviewing ? undefined : 'primary'} aria-expanded={reviewing} onClick={() => setReviewing(!reviewing)}>
            {reviewing ? 'Fechar revisão' : 'Revisar antes de finalizar'}
          </Button>
        </footer>
      )}
      <Collapse open={reviewing && !finalized}>
        <section className={styles.review} aria-label="Revisão do relatório">
          <ReviewPoints item={item} result={result} context={context} onField={jumpTo} />
          <Finish
            blocked={points.filter(({ blocking }) => blocking).length}
            onFinalize={() => {
              finalizeReport(item.id)
              setReviewing(false)
              setView('preview')
              setCelebrating(true)
              top.current?.scrollIntoView({ block: 'start' })
            }}
          />
        </section>
      </Collapse>
    </div>
  )
}

function Finish({ blocked, onFinalize }: { blocked: number; onFinalize: () => void }) {
  return (
    <div className={styles.finish}>
      <p>
        {blocked === 0
          ? 'Você pode finalizar com pontos em aberto. Eles ficam registrados junto com a conclusão.'
          : `Resolva ${blocked === 1 ? 'o ponto marcado' : `os ${blocked} pontos marcados`} como “Impede finalizar”. O modelo do relatório exige.`}
      </p>
      <Button variant="primary" disabled={blocked > 0} onClick={onFinalize}>
        <CircleCheck aria-hidden="true" /> Finalizar investigação
      </Button>
    </div>
  )
}

function ExportMenu({ item, options }: { item: Investigation; options: ReportOptions }) {
  const { language } = item.report
  const name = (extension: string) => `${fileName(item.alertId, options.profile.id, language)}.${extension}`
  const document = () => buildDocument(item, language, options)
  async function pdf(content = document(), file = name('pdf')) {
    try {
      saveFile(file, await exportPdf(content))
      notify('PDF gerado.')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível gerar o PDF.', { tone: 'error' })
    }
  }
  function anonymous() {
    const copy = anonymize(item)
    // O caso original não muda: a cópia existe só neste arquivo.
    saveFile(`${fileName(item.alertId, 'anonimo', language)}.md`, toMarkdown(buildDocument(copy.item, language, { ...options, result: undefined })), 'text/markdown')
    notify(`${copy.replaced} ${copy.replaced === 1 ? 'valor trocado' : 'valores trocados'}. Confira nomes e textos livres antes de compartilhar.`, { tone: 'info' })
  }
  const items: MenuItem[] = [
    { label: 'Markdown', icon: <FileCode />, run: () => saveFile(name('md'), toMarkdown(document()), 'text/markdown') },
    { label: 'Texto (TXT)', icon: <FileText />, run: () => saveFile(name('txt'), toText(document())) },
    { label: 'PDF', icon: <Printer />, run: () => void pdf() },
    {
      label: 'JSON estruturado', icon: <Braces />,
      run: () => saveFile(`${fileName(item.alertId, 'dados')}.json`, JSON.stringify(toStructured(item, options), null, 2), 'application/json'),
    },
    { label: 'Markdown anonimizado', icon: <VenetianMask />, separated: true, run: anonymous },
    ...(isTraining(item.id) ? [] : [{ label: 'Investigação completa, para restaurar', icon: <Save />, run: () => void downloadBackup('case', item.id, item.alertId) }]),
  ]
  return <Menu label="Exportar" icon={<Download aria-hidden="true" />} items={items} />
}

function EditFields(props: {
  item: Investigation
  sections: SectionState[]
  options: ReportOptions
  result: Evaluation
  disabled: boolean
  edit: (recipe: (draft: Report) => void) => void
}) {
  const { item, sections, options, result, disabled, edit } = props
  const { report } = item
  const linked = item.evidence.filter(({ id }) => report.evidenceIds.includes(id)).length
  return (
    <div className={styles.fields}>
      <fieldset className={styles.fields} disabled={disabled}>
        <legend className="sr-only">Decisões</legend>
        <div className={styles.decisions}>
          <Decision
            item={item}
            kind="classification"
            label="Classificação"
            options={CLASSIFICATION}
            allowed={options.profile.classifications}
            suggestion={SUGGESTION[result.classification.suggestion]}
            onChange={(classification) => decide(item.id, { classification })}
          />
          <Decision
            item={item}
            kind="escalation"
            label="Precisa de escalonamento?"
            options={ESCALATION}
            suggestion={ESCALATION_SUGGESTION[result.escalation.suggestion]}
            onChange={(escalation) => decide(item.id, { escalation })}
          />
        </div>
      </fieldset>
      {sections.map((section, index) => (
        <Section
          key={`${report.language}-${section.id}`}
          item={item}
          section={section}
          title={sectionTitle(options.profile.sections[index], report.language, report)}
          disabled={disabled}
        />
      ))}
      <Remediation item={item} result={result} disabled={disabled} />
      <fieldset className={styles.section} disabled={disabled}>
        <div className={styles.sectionHead}>
          <h3>Evidências vinculadas</h3>
          <span className="muted">
            {linked} de {item.evidence.length}
          </span>
        </div>
        {item.evidence.length === 0 && <p className="muted">Registre evidências no caso para vinculá-las aqui.</p>}
        {item.evidence.some(isObservation) && linked === 0 && !disabled && (
          <Button variant="quiet" onClick={() => edit((draft) => void (draft.evidenceIds = item.evidence.filter(isObservation).map(({ id }) => id)))}>
            Vincular todas as observadas
          </Button>
        )}
        <div className={styles.evidence}>
          {item.evidence.map((evidence) => (
            <label key={evidence.id}>
              <input
                type="checkbox"
                checked={report.evidenceIds.includes(evidence.id)}
                onChange={(event) =>
                  edit((draft) => {
                    draft.evidenceIds = event.target.checked
                      ? [...draft.evidenceIds, evidence.id]
                      : draft.evidenceIds.filter((entry) => entry !== evidence.id)
                  })
                }
              />
              <span className="mono">{evidenceCode(evidence.number)}</span>
              <span>{evidence.title}</span>
              <KindTag value={evidence.kind} />
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}

/** Uma seção: o texto, de onde ele veio e a comparação com a versão automática. */
function Section({ item, section, title, disabled }: { item: Investigation; section: SectionState; title: string; disabled: boolean }) {
  const [panel, setPanel] = useState<'trace' | 'diff'>()
  const { language } = item.report
  const { id, text, automatic, manual, outdated } = section
  const field = fieldId(item.id, id)
  const empty = !text.trim()
  const toggle = (next: 'trace' | 'diff') => setPanel(panel === next ? undefined : next)
  return (
    <div className={styles.section} data-manual={manual}>
      <div className={styles.sectionHead}>
        <label htmlFor={field}>{title}</label>
        {empty ? (
          <Pending />
        ) : outdated ? (
          <Tag tone="amber"><CircleAlert aria-hidden="true" /> Seu texto, dados mudaram</Tag>
        ) : manual ? (
          <Tag><UserPen aria-hidden="true" /> Seu texto</Tag>
        ) : (
          <Tag tone="lavender"><Sparkles aria-hidden="true" /> Automático</Tag>
        )}
      </div>
      <textarea
        id={field}
        className={ui.input}
        data-auto={!manual && !empty}
        rows={2}
        lang={language === 'pt' ? 'pt-BR' : 'en'}
        readOnly={disabled}
        placeholder={SECTION_LIBRARY[id].hint}
        value={text}
        onChange={(event) => editSection(item.id, language, id, event.target.value, automatic)}
      />
      <div className={styles.sectionActions}>
        <Button variant="quiet" disabled={empty} onClick={() => void copyText(text, 'Seção copiada.')}>
          <Copy aria-hidden="true" /> Copiar
        </Button>
        <Button variant="quiet" aria-expanded={panel === 'trace'} onClick={() => toggle('trace')}>
          <ListTree aria-hidden="true" /> De onde veio
        </Button>
        {manual && !disabled && (
          <Button variant="quiet" aria-expanded={panel === 'diff'} onClick={() => toggle('diff')}>
            <GitCompareArrows aria-hidden="true" /> Comparar com a automática
          </Button>
        )}
      </div>
      <Collapse open={panel === 'trace'}>
        <Trace item={item} section={section} />
      </Collapse>
      <Collapse open={panel === 'diff' && manual && !disabled}>
        <Comparison
          before={text}
          after={automatic.text}
          outdated={outdated}
          onKeep={() => {
            keepSection(item.id, language, id, automatic)
            setPanel(undefined)
          }}
          onReplace={() => {
            regenerateSection(item.id, language, id, automatic)
            setPanel(undefined)
          }}
        />
      </Collapse>
    </div>
  )
}

function Comparison(props: { before: string; after: string; outdated: boolean; onKeep: () => void; onReplace: () => void }) {
  const parts = useMemo(() => compareTexts(props.before, props.after), [props.before, props.after])
  return (
    <div className={styles.panel}>
      <p className="muted">
        <del>Riscado</del> está só no seu texto. <ins>Sublinhado</ins> está só na versão automática de agora.
      </p>
      <p className={styles.diff}>
        {parts.map(({ kind, text }, index) =>
          kind === 'same' ? <span key={index}>{text}</span> : kind === 'removed' ? <del key={index}>{text}</del> : <ins key={index}>{text}</ins>,
        )}
        {!props.after.trim() && ' (A versão automática está vazia.)'}
      </p>
      <div className={styles.panelActions}>
        <Button onClick={props.onKeep} disabled={!props.outdated}>Manter o meu</Button>
        <Button variant="primary" onClick={props.onReplace}>
          <RefreshCw aria-hidden="true" /> Usar a automática
        </Button>
      </div>
    </div>
  )
}

const Pending = () => (
  <span className={styles.pending}>
    <i aria-hidden="true" /> A preencher
  </span>
)

function Decision<T extends string>(props: {
  item: Investigation
  kind: DecisionKind
  label: string
  options: Record<T, string>
  allowed?: string[]
  suggestion: string
  onChange: (value: T) => void
}) {
  const { item, kind } = props
  const name = useId()
  const value = item.report[kind] as string
  return (
    <fieldset id={fieldId(item.id, kind)} className={styles.decision}>
      <legend>
        {props.label} {!value && <Pending />}
      </legend>
      <div>
        {(Object.entries(props.options) as [T, string][])
          .filter(([option]) => !props.allowed || props.allowed.includes(option) || option === value)
          .map(([option, label]) => (
            <label key={option} data-checked={option === value}>
              <input type="radio" name={name} checked={option === value} onChange={() => props.onChange(option)} />
              {label}
            </label>
          ))}
      </div>
      <p className={styles.suggestion}>Sugestão do motor: {props.suggestion.toLowerCase()}. A decisão é sua.</p>
      {value && (
        <textarea
          className={ui.input}
          rows={1}
          aria-label={`Justificativa: ${props.label.toLowerCase()}`}
          placeholder="Justificativa sua, se quiser acrescentar"
          value={currentDecision(item, kind)?.justification ?? ''}
          onChange={(event) => justify(item.id, kind, event.target.value)}
        />
      )}
    </fieldset>
  )
}

function Preview({ item, options }: { item: Investigation; options: ReportOptions }) {
  const { language } = item.report
  const document = buildDocument(item, language, options)
  return (
    <article className={styles.preview} lang={language === 'pt' ? 'pt-BR' : 'en'}>
      <header>
        <p className="mono">
          {item.alertId} {isDraft(item) && <Tag tone="amber">{REPORT_WORDS.draft[language]}</Tag>}
        </p>
        <h2>{REPORT_WORDS.title[language]}</h2>
        <p>{item.title}</p>
      </header>
      <dl>
        {document.meta.slice(1).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {document.sections.map((section, index) => (
        <section key={index}>
          <h3>{section.title}</h3>
          {section.blocks.map((block, position) => <PreviewBlock key={position} block={block} empty={REPORT_WORDS.empty[language]} />)}
        </section>
      ))}
    </article>
  )
}

function PreviewBlock({ block, empty }: { block: Block; empty: string }) {
  if (block.type === 'paragraph') return <p>{block.text === empty ? <em className={styles.gap}>{empty}</em> : block.text}</p>
  if (block.type === 'list') return <ul>{block.items.map((line, index) => <li key={index}>{line}</li>)}</ul>
  return (
    <div className={ui.tableScroll}>
      <table className={ui.table}>
        <thead><tr>{block.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, index) => <tr key={index}>{row.map((cell, position) => <td key={position}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

/** O que o motor sugeria no fechamento, ao lado do que a analista decidiu. */
function Snapshot({ item }: { item: Investigation }) {
  const { snapshot, classification, escalation } = item.report
  if (!snapshot || !classification || !escalation) return null
  const lines: [string, string][] = [
    ['Sua classificação', CLASSIFICATION[classification]],
    ['Sugestão do motor', SUGGESTION[snapshot.suggestion as keyof typeof SUGGESTION]],
    ['Seu escalonamento', ESCALATION[escalation]],
    ['Sugestão do motor', ESCALATION_SUGGESTION[snapshot.escalation as keyof typeof ESCALATION_SUGGESTION]],
    ['Regras acionadas', snapshot.rules.join(', ') || 'Nenhuma'],
    ['Playbook e motor', `${snapshot.playbook}, motor ${snapshot.engineVersion}`],
  ]
  return (
    <section className={styles.snapshot} aria-label="Registro do fechamento">
      <h3>Registro do fechamento</h3>
      <dl>
        {lines.map(([label, value], index) => (
          <div key={index}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {snapshot.pending.length > 0 && (
        <>
          <h4>Pontos em aberto ao finalizar</h4>
          <ul>
            {snapshot.pending.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
