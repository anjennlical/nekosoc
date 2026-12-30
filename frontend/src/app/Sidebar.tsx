import {
  BookOpen,
  CalendarHeart,
  ChartNoAxesColumnIncreasing,
  FileText,
  NotebookPen,
  NotebookTabs,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
} from 'lucide-react'
import { motion } from 'motion/react'
import { NavLink, useLocation } from 'react-router-dom'
import { setPreferences, usePreferences } from '../data/store'
import { NekoArt } from '../mascot/Neko'
import { IconButton } from '../ui'
import { Clouds, Sparkles } from './Decor'
import styles from './shell.module.css'

const AREAS = [
  { to: '/', label: 'Meu turno', Icon: CalendarHeart },
  { to: '/diario', label: 'Diário de turnos', Icon: NotebookPen },
  { to: '/investigacoes', label: 'Investigações', Icon: Search },
  { to: '/indicadores', label: 'Indicadores', Icon: ChartNoAxesColumnIncreasing },
  { to: '/playbooks', label: 'Playbooks', Icon: BookOpen },
  { to: '/caderno', label: 'Caderno', Icon: NotebookTabs },
  { to: '/relatorios', label: 'Relatórios', Icon: FileText },
  { to: '/configuracoes', label: 'Configurações', Icon: Settings },
]

export function Sidebar() {
  const { sidebarCollapsed: collapsed, mascot } = usePreferences()
  const { pathname } = useLocation()
  return (
    <aside className={styles.sidebar} data-collapsed={collapsed}>
      <NavLink to="/" className={styles.brand} aria-label="NekoSOC, início">
        <Sparkles className={styles.brandSparkles} />
        {mascot && <NekoArt mood="success" withProp={false} className={styles.brandNeko} />}
        <span className={styles.wordmark} aria-hidden="true">
          neko<b>soc</b>
        </span>
        <span className={styles.tagline}>Meu caderno de investigações</span>
      </NavLink>
      <nav aria-label="Áreas">
        {AREAS.map(({ to, label, Icon }) => {
          const active = to === '/' ? pathname === '/' : pathname.startsWith(to)
          return (
            <NavLink key={to} to={to} end={to === '/'} title={collapsed ? label : undefined} data-active={active}>
              {active && <motion.i layoutId="nav" className={styles.navThumb} transition={{ duration: 0.24 }} />}
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          )
        })}
      </nav>
      <Clouds className={styles.sidebarClouds} />
      <IconButton
        className={styles.collapse}
        label={collapsed ? 'Expandir menu' : 'Recolher menu'}
        aria-expanded={!collapsed}
        onClick={() => setPreferences({ sidebarCollapsed: !collapsed })}
      >
        {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
      </IconButton>
    </aside>
  )
}
