import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { closeTip, TIPS, useTip } from '../../data/mentor'
import { usePreferences } from '../../data/store'
import { NekoArt } from '../../mascot/Neko'
import { Button } from '../../ui'
import { spring } from '../../ui/motion'
import styles from './mentor.module.css'

/** Balão discreto no canto. Não rouba o foco, não tem tempo para acabar e não volta. */
export function Mentor() {
  const id = useTip()
  const { mascot, mentoring } = usePreferences()
  const area = useLocation().pathname.split('/').slice(0, 3).join('/')
  useEffect(() => closeTip, [area])
  return (
    <div className={styles.corner} role="status">
      <AnimatePresence>
        {id && mentoring && (
          <motion.div
            key={id}
            className={styles.tip}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={spring}
          >
            {mascot && <NekoArt mood={id === 'evidence' ? 'success' : 'idle'} pose="peek" className={styles.neko} />}
            <div>
              <p>{TIPS[id]}</p>
              <Button variant="quiet" onClick={closeTip}>
                Entendi
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
