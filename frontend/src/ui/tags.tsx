import {
  BadgeCheck,
  ChevronDown,
  ChevronsUp,
  ChevronUp,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  ClipboardPen,
  Equal,
  FlaskConical,
  Hourglass,
  Lightbulb,
  Paperclip,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  TriangleAlert,
  Waypoints,
} from 'lucide-react'
import { Tag, type Tone } from '.'
import { EVIDENCE_KIND, REPUTATION, SEVERITY, STATUS } from '../domain/labels'
import type { CaseStatus, EvidenceKind, Reputation, Severity } from '../domain/types'

type Look = [typeof Search, Tone | undefined]

const SEVERITY_LOOK: Record<Severity, Look> = {
  critical: [Siren, 'rose'],
  high: [ChevronsUp, 'rose'],
  medium: [Equal, 'amber'],
  low: [ChevronDown, 'green'],
}
const STATUS_LOOK: Record<CaseStatus, Look> = {
  open: [CircleDashed, undefined],
  investigating: [Search, 'lavender'],
  waiting: [Hourglass, 'amber'],
  closed: [CircleCheck, 'green'],
}
const REPUTATION_LOOK: Record<Reputation, Look> = {
  malicious: [ShieldAlert, 'rose'],
  suspicious: [TriangleAlert, 'amber'],
  clean: [ShieldCheck, 'green'],
  unknown: [CircleQuestionMark, undefined],
}
export const KIND_LOOK: Record<EvidenceKind, Look> = {
  evidence: [Paperclip, 'rose'],
  reported: [ClipboardPen, 'amber'],
  inference: [Waypoints, undefined],
  hypothesis: [Lightbulb, 'lavender'],
  conclusion: [BadgeCheck, 'green'],
}

function Look({ look: [Icon, tone], label }: { look: Look; label: string }) {
  return (
    <Tag tone={tone}>
      <Icon aria-hidden="true" />
      {label}
    </Tag>
  )
}

export const SeverityTag = ({ value }: { value: Severity }) => (
  <Look look={SEVERITY_LOOK[value]} label={SEVERITY[value]} />
)
export const StatusTag = ({ value }: { value: CaseStatus }) => (
  <Look look={STATUS_LOOK[value]} label={STATUS[value]} />
)
export const ReputationTag = ({ value }: { value: Reputation }) => (
  <Look look={REPUTATION_LOOK[value]} label={REPUTATION[value]} />
)
export const KindTag = ({ value }: { value: EvidenceKind }) => (
  <Look look={KIND_LOOK[value]} label={EVIDENCE_KIND[value].label} />
)
export const DemoTag = () => (
  <Tag tone="demo">
    <FlaskConical aria-hidden="true" /> Demonstração
  </Tag>
)
export const ActionTag = ({ value }: { value: string }) =>
  !value ? null : /block|deny|denied|drop|bloque/i.test(value) ? (
    <Tag tone="rose">
      <ShieldCheck aria-hidden="true" />
      {value}
    </Tag>
  ) : (
    <Tag>
      <ChevronUp aria-hidden="true" />
      {value}
    </Tag>
  )
