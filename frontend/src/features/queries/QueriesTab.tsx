import { ArrowRight, ClipboardCheck, Copy, Eye, PencilLine, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { addQuery, caseList, recordResult, removeItem } from '../../data/actions'
import { mentor } from '../../data/mentor'
import { usePreferences, useWorkspace } from '../../data/store'
import { moment } from '../../domain/dates'
import type { TemplateId } from '../../domain/query-builder/fields'
import {
  buildQuery,
  getTemplate,
  PARAM_LABEL,
  TEMPLATES,
  type QueryParam,
  type QueryValues,
} from '../../domain/query-builder/spl'
import { suggestValues } from '../../domain/query-builder/suggest'
import { evidenceCode } from '../../domain/report'
import type { Investigation, QueryRecord } from '../../domain/types'
import { Button, Chevron, Collapse, Field, IconButton, Tag, ui } from '../../ui'
import { copyText, notify } from '../../ui/toasts'
import { isTraining } from '../onboarding/scenario'
import styles from './queries.module.css'

const GROUPS = [...new Set(TEMPLATES.map(({ group }) => group))]

export function QueriesTab({ item }: { item: Investigation }) {
  return (
    <div className={styles.tab}>
      <Builder item={item} />
      <Records item={item} />
    </div>
  )
}

function Builder({ item }: { item: Investigation }) {
  const { state } = useLocation()
  const { learning } = usePreferences()
  const { fieldMapping } = useWorkspace()
  const start: TemplateId = state?.template ?? 'scope-destination'
  const initial = (id: TemplateId, value?: string): QueryValues => {
    const values = suggestValues(item, id)
    return value ? { ...values, [getTemplate(id).indicator]: value } : values
  }
  const [id, setId] = useState(start)
  const [values, setValues] = useState(() => initial(start, state?.value))
  const [touched, setTouched] = useState(false)
  const [custom, setCustom] = useState<string | null>(null)
  const [explain, setExplain] = useState(learning)
  const template = getTemplate(id)
  const built = buildQuery(id, values, fieldMapping)
  const spl = custom ?? (built.ok ? built.spl : '')
  const errors = built.ok ? {} : built.errors

  function choose(next: TemplateId) {
    setId(next)
    setValues(initial(next))
    setCustom(null)
    setTouched(false)
  }
  function change(param: QueryParam, value: string) {
    setValues({ ...values, [param]: value })
    setCustom(null)
  }

  return (
    <section data-tour="spl" aria-labelledby="builder-title">
      <h2 id="builder-title">Montar consulta SPL</h2>
      <p className="muted">Copie e execute no seu SIEM. O app nunca executa consultas.</p>
      <div className={styles.form}>
        <Field label="Modelo" className={styles.wide}>
          {(control) => (
            <select {...control} value={id} onChange={(event) => choose(event.target.value as TemplateId)}>
              {GROUPS.map((group) => (
                <optgroup key={group} label={group}>
                  {TEMPLATES.filter((entry) => entry.group === group).map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}
        </Field>
        {template.params.map((param) => (
          <Field key={param} label={PARAM_LABEL[param]} error={touched || values[param] ? errors[param] : undefined}>
            {(control) => (
              <input
                {...control}
                className={`${control.className} mono`}
                type={param === 'at' ? 'datetime-local' : 'text'}
                step={param === 'at' ? 1 : undefined}
                inputMode={param === 'minutes' ? 'numeric' : undefined}
                spellCheck={false}
                autoComplete="off"
                value={values[param] ?? ''}
                onBlur={() => setTouched(true)}
                onChange={(event) => change(param, event.target.value)}
              />
            )}
          </Field>
        ))}
      </div>
      <p className={styles.objective}>{template.objective}</p>
      {errors.mapping && (
        <p className={ui.error}>
          {errors.mapping} <Link to="/configuracoes">Abrir Configurações</Link>
        </p>
      )}
      {custom !== null ? (
        <textarea
          className={`${ui.input} mono ${styles.editor}`}
          aria-label="Consulta SPL"
          rows={3}
          spellCheck={false}
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
        />
      ) : (
        <pre className={styles.spl} aria-label="Consulta SPL" tabIndex={0}>
          {spl || 'Preencha os campos acima para montar a consulta.'}
        </pre>
      )}
      {built.ok && custom === null && built.warnings.map((warning) => <p key={warning} className={ui.hint}>{warning}</p>)}
      <div className={styles.actions}>
        <Button variant="primary" disabled={!spl.trim()} onClick={() => void copyText(spl, 'Consulta copiada.')}>
          <Copy aria-hidden="true" /> Copiar SPL
        </Button>
        <Button
          disabled={!spl.trim() || item.status === 'closed'}
          onClick={() => {
            addQuery(item.id, { templateId: custom === null ? id : null, title: template.title, spl })
            notify('Consulta guardada no caso. Registre o resultado quando executar.')
            if (!isTraining(item.id)) mentor('query')
          }}
        >
          <Plus aria-hidden="true" /> Guardar no caso
        </Button>
        {custom === null ? (
          <Button variant="quiet" disabled={!spl} onClick={() => setCustom(spl)}>
            <PencilLine aria-hidden="true" /> Editar
          </Button>
        ) : (
          <Button variant="quiet" onClick={() => setCustom(null)}>
            <RotateCcw aria-hidden="true" /> Voltar ao modelo
          </Button>
        )}
        <Button variant="quiet" aria-expanded={explain} onClick={() => setExplain(!explain)}>
          Entender a consulta <Chevron open={explain} />
        </Button>
      </div>
      <Collapse open={explain}>
        <div className={styles.explain}>
          {custom !== null ? (
            <p className="muted">Você editou a consulta. A explicação vale para o modelo original.</p>
          ) : (
            built.ok && (
              <dl className={styles.parts}>
                {built.parts.map((part) => (
                  <div key={part.text}>
                    <dt className="mono">{part.pipe ? `| ${part.text}` : part.text}</dt>
                    <dd>{part.explain}</dd>
                  </div>
                ))}
              </dl>
            )
          )}
          <dl className={styles.guide}>
            <div>
              <dt>Indicador usado</dt>
              <dd>{PARAM_LABEL[template.indicator]}</dd>
            </div>
            <div>
              <dt>Resultado esperado</dt>
              <dd>{template.expected}</dd>
            </div>
            <div>
              <dt>O que observar</dt>
              <dd>{template.observe}</dd>
            </div>
            <div>
              <dt>Depois disso</dt>
              <dd>{template.next}</dd>
            </div>
          </dl>
        </div>
      </Collapse>
    </section>
  )
}

function Records({ item }: { item: Investigation }) {
  return (
    <section data-tour="queries" aria-labelledby="records-title">
      <h2 id="records-title">Consultas do caso</h2>
      {item.queries.length === 0 ? (
        <p className="muted">
          Guarde aqui o que pretende pesquisar. Depois de executar no SIEM, traga o resultado, mesmo que venha vazio.
        </p>
      ) : (
        <ul className={styles.records}>
          {item.queries.map((query) => (
            <Record key={query.id} item={item} query={query} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Record({ item, query }: { item: Investigation; query: QueryRecord }) {
  const [open, setOpen] = useState(false)
  const [spl, setSpl] = useState(query.spl)
  const [count, setCount] = useState(query.resultCount)
  const [result, setResult] = useState(query.result)
  const [asEvidence, setAsEvidence] = useState(true)
  const executed = query.status === 'executed'
  const evidence = item.evidence.find(({ id }) => id === query.evidenceId)
  return (
    <li>
      <header>
        <strong>{query.title}</strong>
        <Tag tone={executed ? 'green' : 'amber'}>
          {executed ? <ClipboardCheck aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {executed ? 'Executada por você' : 'Ainda não executada'}
        </Tag>
        <span className="muted">
          {executed && query.executedAt ? moment(query.executedAt) : moment(query.createdAt)}
          {executed && `, ${query.resultCount || 'sem contagem de'} resultado(s)`}
          {evidence && `, ${evidenceCode(evidence.number)}`}
        </span>
        <span className={styles.recordTools}>
          <IconButton label="Copiar SPL" onClick={() => void copyText(query.spl, 'Consulta copiada.')}>
            <Copy aria-hidden="true" />
          </IconButton>
          <IconButton
            label={`Excluir consulta ${query.title}`}
            onClick={() => removeItem(caseList(item.id, 'queries'), query.id, 'Consulta excluída.')}
          >
            <Trash2 aria-hidden="true" />
          </IconButton>
        </span>
      </header>
      <pre className={styles.spl}>{query.spl}</pre>
      <Button variant="quiet" aria-expanded={open} disabled={item.status === 'closed'} onClick={() => setOpen(!open)}>
        <ArrowRight aria-hidden="true" /> {executed ? 'Editar resultado' : 'Já executei, registrar resultado'}
      </Button>
      <Collapse open={open}>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
            recordResult(item.id, query.id, { spl, resultCount: count, result, asEvidence })
            setOpen(false)
            notify(asEvidence ? 'Resultado guardado como evidência.' : 'Resultado guardado na consulta.')
          }}
        >
          <Field label="Consulta que você executou" className={styles.wide}>
            {(control) => (
              <textarea
                {...control}
                className={`${control.className} mono`}
                rows={2}
                spellCheck={false}
                value={spl}
                onChange={(event) => setSpl(event.target.value)}
              />
            )}
          </Field>
          <Field label="Quantos resultados vieram" hint="Zero também é um resultado.">
            {(control) => (
              <input
                {...control}
                required
                inputMode="numeric"
                pattern="[0-9]{1,9}"
                title="Use só números"
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            )}
          </Field>
          <Field label="O que apareceu" className={styles.wide}>
            {(control) => (
              <textarea
                {...control}
                className={`${control.className} mono`}
                rows={5}
                wrap="off"
                spellCheck={false}
                placeholder="Cole as linhas relevantes. Remova senhas e tokens antes."
                value={result}
                onChange={(event) => setResult(event.target.value)}
              />
            )}
          </Field>
          <label className={styles.check}>
            <input type="checkbox" checked={asEvidence} onChange={(event) => setAsEvidence(event.target.checked)} />
            Registrar também como evidência
          </label>
          <div className={styles.formActions}>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" variant="primary">
              Guardar resultado
            </Button>
          </div>
        </form>
      </Collapse>
    </li>
  )
}
