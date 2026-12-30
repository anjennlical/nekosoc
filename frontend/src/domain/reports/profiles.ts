import type { Language, ReportProfile, SectionId } from '../types'
import { say, type Phrase } from './phrases'

/** Seções que um perfil pode usar. O conteúdo é o mesmo em qualquer perfil; mudam nome e ordem. */
export const SECTION_LIBRARY: Record<SectionId, { title: Phrase; hint: string; layout: 'paragraph' | 'list' }> = {
  executiveSummary: { title: say('Resumo executivo', 'Executive Summary'), hint: 'O que aconteceu, para quem não vai ler o resto', layout: 'paragraph' },
  alertDetails: { title: say('Detalhes do alerta', 'Alert Details'), hint: 'Identificação, origem e severidade', layout: 'list' },
  time: { title: say('Horário da atividade', 'Time of Activity'), hint: 'Início, fim e fuso usado na fonte', layout: 'list' },
  scope: { title: say('Escopo da investigação', 'Investigation Scope'), hint: 'Período, fontes e consultas', layout: 'list' },
  entities: { title: say('Entidades afetadas', 'Affected Entities'), hint: 'Dispositivos, contas e endereços', layout: 'list' },
  timeline: { title: say('Linha do tempo', 'Timeline'), hint: 'Eventos em ordem', layout: 'list' },
  findings: { title: say('Evidências e achados', 'Evidence and Findings'), hint: 'O que cada evidência mostra', layout: 'list' },
  attackIndicators: { title: say('Indicadores de comprometimento', 'Indicators of Compromise'), hint: 'Só o que tem reputação registrada', layout: 'list' },
  impact: { title: say('Avaliação de impacto', 'Impact Assessment'), hint: 'O que foi e o que não foi afetado', layout: 'list' },
  classificationReason: { title: say('Classificação do incidente', 'Incident Classification'), hint: 'Cite as evidências que sustentam a decisão', layout: 'list' },
  escalationReason: { title: say('Decisão de escalonamento', 'Escalation Decision'), hint: 'Impacto, escopo e ações que faltam', layout: 'list' },
  remediation: { title: say('Ações recomendadas', 'Recommended Actions'), hint: 'Uma ação por linha', layout: 'list' },
  limitations: { title: say('Limitações da investigação', 'Investigation Limitations'), hint: 'O que não foi possível verificar', layout: 'list' },
  references: { title: say('Referências das evidências', 'Evidence References'), hint: 'Códigos citados no relatório', layout: 'list' },
}

export const SECTION_IDS = Object.keys(SECTION_LIBRARY) as SectionId[]

const section = (id: SectionId, title: Phrase = SECTION_LIBRARY[id].title, required = true) => ({ id, title: { ...title }, required })

export const TRYHACKME_PROFILE: ReportProfile = {
  id: 'tryhackme',
  version: '1.0.0',
  builtin: true,
  name: 'TryHackMe SOC Simulator',
  description: 'As seis partes do Case Report do laboratório, prontas para copiar uma a uma.',
  sections: [
    section('time'),
    section('entities', say('Lista de entidades afetadas', 'List of Affected Entities')),
    section('classificationReason', say('Motivo para classificar como {classification}', 'Reason for Classifying as {classification}')),
    section('escalationReason', say('Motivo para {escalation} o alerta', 'Reason for {escalation} the Alert')),
    section('remediation', say('Ações de remediação recomendadas', 'Recommended Remediation Actions')),
    section('attackIndicators', say('Lista de indicadores de ataque', 'List of Attack Indicators')),
  ],
  language: 'pt',
  classifications: ['true_positive', 'false_positive'],
  policyId: 'lab',
  rules: { requireEvidence: true, requireWindow: false, blockOnContradiction: false },
  defang: true,
}

export const PROFESSIONAL_PROFILE: ReportProfile = {
  id: 'professional',
  version: '1.0.0',
  builtin: true,
  name: 'Professional SOC Report',
  description: 'Relatório completo, com escopo, linha do tempo, limitações e referências.',
  sections: [
    section('executiveSummary'),
    section('alertDetails'),
    section('scope'),
    section('entities'),
    section('timeline'),
    section('findings'),
    section('attackIndicators'),
    section('impact'),
    section('classificationReason'),
    section('escalationReason'),
    section('remediation'),
    section('limitations'),
    section('references'),
  ],
  language: 'pt',
  classifications: ['true_positive', 'false_positive', 'inconclusive'],
  policyId: 'professional',
  rules: { requireEvidence: true, requireWindow: true, blockOnContradiction: true },
  defang: true,
}

export const BUILTIN_PROFILES = [TRYHACKME_PROFILE, PROFESSIONAL_PROFILE]

/** Um perfil excluído não invalida o caso: ele volta ao padrão. */
export const getProfile = (id: string, custom: ReportProfile[] = []) =>
  [...BUILTIN_PROFILES, ...custom].find((profile) => profile.id === id) ?? TRYHACKME_PROFILE

const CLASSIFICATION_WORD: Record<string, Phrase> = {
  true_positive: say('True Positive', 'True Positive'),
  false_positive: say('False Positive', 'False Positive'),
  inconclusive: say('Inconclusivo', 'Inconclusive'),
  '': say('True ou False Positive', 'True or False Positive'),
}
const ESCALATION_WORD: Record<string, Phrase> = {
  yes: say('escalonar', 'Escalating'),
  no: say('não escalonar', 'Not Escalating'),
  '': say('escalonar ou não', 'Escalating or Not Escalating'),
}

/** Título com a decisão atual, como no formulário do laboratório. */
export const sectionTitle = (
  entry: ReportProfile['sections'][number],
  language: Language,
  report: { classification: string; escalation: string },
) =>
  entry.title[language]
    .replace('{classification}', CLASSIFICATION_WORD[report.classification][language])
    .replace('{escalation}', ESCALATION_WORD[report.escalation][language])
