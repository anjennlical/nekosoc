import { ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { removeItem } from '../../data/actions'
import { mutate, useWorkspace } from '../../data/store'
import { CLASSIFICATION } from '../../domain/labels'
import { BUILTIN_PROFILES, getProfile, SECTION_IDS, SECTION_LIBRARY } from '../../domain/reports/profiles'
import { getPolicy, POLICIES } from '../../domain/rules/escalation'
import type { ReportProfile } from '../../domain/types'
import { Button, Field, IconButton, Tag, ui } from '../../ui'
import styles from './settings.module.css'

/** Sobe o último número a cada mudança: o caso guarda qual versão usou. */
const bump = (version: string) => version.replace(/\d+$/, (last) => String(Number(last) + 1))

export function Profiles() {
  const { profiles, defaultProfileId } = useWorkspace()
  const all = [...BUILTIN_PROFILES, ...profiles]
  const [open, setOpen] = useState<string>()

  function duplicate(source: ReportProfile) {
    const id = crypto.randomUUID()
    mutate((data) => {
      data.profiles.push({ ...structuredClone(source), id, builtin: false, version: '1.0.0', name: `${source.name} (cópia)`.slice(0, 80) })
    })
    setOpen(id)
  }

  return (
    <>
      <p className="muted">
        O modelo define seções, ordem e exigências. Ele nunca muda os fatos do caso. Os dois originais não são
        editáveis: duplique um para adaptar.
      </p>
      <Field label="Modelo dos próximos casos" className={styles.name}>
        {(control) => (
          <select
            {...control}
            value={getProfile(defaultProfileId, profiles).id}
            onChange={(event) => mutate((data) => void (data.defaultProfileId = event.target.value))}
          >
            {all.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </Field>
      <ul className={styles.profiles}>
        {all.map((profile) => (
          <li key={profile.id}>
            <div>
              <span>
                <strong>{profile.name}</strong> {profile.builtin && <Tag>Original</Tag>}
                <small>
                  {profile.sections.length} seções, {getPolicy(profile.policyId).title.toLowerCase()}, versão {profile.version}
                </small>
              </span>
              {!profile.builtin && (
                <Button variant="quiet" aria-expanded={open === profile.id} onClick={() => setOpen(open === profile.id ? undefined : profile.id)}>
                  {open === profile.id ? 'Fechar' : 'Editar'}
                </Button>
              )}
              <IconButton label={`Duplicar ${profile.name}`} onClick={() => duplicate(profile)}>
                <Copy aria-hidden="true" />
              </IconButton>
              {!profile.builtin && (
                <IconButton label={`Excluir ${profile.name}`} onClick={() => removeItem((data) => data.profiles, profile.id, 'Modelo excluído.')}>
                  <Trash2 aria-hidden="true" />
                </IconButton>
              )}
            </div>
            {open === profile.id && !profile.builtin && <ProfileForm profile={profile} />}
          </li>
        ))}
      </ul>
    </>
  )
}

function ProfileForm({ profile }: { profile: ReportProfile }) {
  const edit = (recipe: (draft: ReportProfile) => void) =>
    mutate((data) => {
      const draft = data.profiles.find(({ id }) => id === profile.id)
      if (!draft) return
      recipe(draft)
      draft.version = bump(draft.version)
    })
  const unused = SECTION_IDS.filter((id) => !profile.sections.some((entry) => entry.id === id))
  const rules: [keyof ReportProfile['rules'], string][] = [
    ['requireEvidence', 'Exigir ao menos uma evidência vinculada'],
    ['requireWindow', 'Exigir o período consultado'],
    ['blockOnContradiction', 'Impedir finalizar com informações contraditórias'],
  ]
  return (
    <div className={styles.profileForm}>
      <Field label="Nome">
        {(control) => <input {...control} maxLength={80} value={profile.name} onChange={(event) => edit((draft) => void (draft.name = event.target.value))} />}
      </Field>
      <Field label="Descrição">
        {(control) => <input {...control} maxLength={300} value={profile.description} onChange={(event) => edit((draft) => void (draft.description = event.target.value))} />}
      </Field>
      <div className={styles.mapping}>
        <Field label="Idioma inicial">
          {(control) => (
            <select {...control} value={profile.language} onChange={(event) => edit((draft) => void (draft.language = event.target.value as 'pt' | 'en'))}>
              <option value="pt">Português</option>
              <option value="en">English</option>
            </select>
          )}
        </Field>
        <Field label="Política de escalonamento">
          {(control) => (
            <select {...control} value={profile.policyId} onChange={(event) => edit((draft) => void (draft.policyId = event.target.value))}>
              {POLICIES.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
            </select>
          )}
        </Field>
      </div>
      <fieldset>
        <legend>Seções, na ordem do relatório</legend>
        <ol className={styles.sections}>
          {profile.sections.map((entry, index) => {
            const name = SECTION_LIBRARY[entry.id].title.pt
            const move = (step: number) =>
              edit((draft) => {
                const [moved] = draft.sections.splice(index, 1)
                draft.sections.splice(index + step, 0, moved)
              })
            return (
              <li key={entry.id}>
                <input className={ui.input} aria-label={`Título em português: ${name}`} maxLength={120} value={entry.title.pt} onChange={(event) => edit((draft) => void (draft.sections[index].title.pt = event.target.value))} />
                <input className={ui.input} lang="en" aria-label={`Título em inglês: ${name}`} maxLength={120} value={entry.title.en} onChange={(event) => edit((draft) => void (draft.sections[index].title.en = event.target.value))} />
                <label>
                  <input type="checkbox" checked={entry.required} onChange={(event) => edit((draft) => void (draft.sections[index].required = event.target.checked))} />
                  Obrigatória
                </label>
                <span>
                  <IconButton label={`Subir ${name}`} disabled={index === 0} onClick={() => move(-1)}><ArrowUp aria-hidden="true" /></IconButton>
                  <IconButton label={`Descer ${name}`} disabled={index === profile.sections.length - 1} onClick={() => move(1)}><ArrowDown aria-hidden="true" /></IconButton>
                  <IconButton label={`Tirar ${name}`} disabled={profile.sections.length === 1} onClick={() => edit((draft) => void draft.sections.splice(index, 1))}><Trash2 aria-hidden="true" /></IconButton>
                </span>
              </li>
            )
          })}
        </ol>
        {unused.length > 0 && (
          <select
            className={`${ui.input} ${styles.name}`}
            aria-label="Incluir seção"
            value=""
            onChange={(event) => {
              const id = unused.find((entry) => entry === event.target.value)
              if (id) edit((draft) => void draft.sections.push({ id, title: { ...SECTION_LIBRARY[id].title }, required: false }))
            }}
          >
            <option value="">Incluir seção</option>
            {unused.map((id) => <option key={id} value={id}>{SECTION_LIBRARY[id].title.pt}</option>)}
          </select>
        )}
      </fieldset>
      <fieldset className={styles.checks}>
        <legend>Classificações aceitas</legend>
        {(Object.entries(CLASSIFICATION) as [ReportProfile['classifications'][number], string][]).map(([value, label]) => (
          <label key={value}>
            <input
              type="checkbox"
              checked={profile.classifications.includes(value)}
              disabled={profile.classifications.length === 1 && profile.classifications[0] === value}
              onChange={(event) =>
                edit((draft) => {
                  draft.classifications = event.target.checked ? [...draft.classifications, value] : draft.classifications.filter((entry) => entry !== value)
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.checks}>
        <legend>Regras de revisão</legend>
        {rules.map(([key, label]) => (
          <label key={key}>
            <input type="checkbox" checked={profile.rules[key]} onChange={(event) => edit((draft) => void (draft.rules[key] = event.target.checked))} />
            {label}
          </label>
        ))}
        <label>
          <input type="checkbox" checked={profile.defang} onChange={(event) => edit((draft) => void (draft.defang = event.target.checked))} />
          Desarmar URLs e endereços no texto (hxxp, [.])
        </label>
      </fieldset>
    </div>
  )
}
