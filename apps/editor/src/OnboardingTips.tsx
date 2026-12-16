import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Circle, ChevronDown, ChevronUp, GraduationCap } from 'lucide-react'
import {
  ONBOARDING_TIPS,
  markTipDone,
  onboardingComplete,
  readOnboardingState,
  writeOnboardingState,
  type OnboardingState,
} from '../../../packages/project-schema/src'

const AREA_COLORS: Record<string, string> = {
  hub: '#7cc7ff',
  scene: '#c3a6ff',
  inspector: '#f3a05d',
  play: '#7ee787',
  export: '#ffd166',
}

/**
 * v3.3 Interactive Onboarding: concise contextual first-steps checklist shown
 * on the Project Hub. Progress persists per-browser in localStorage; the panel
 * collapses itself once every step is done.
 */
export function OnboardingTips() {
  const [state, setState] = useState<OnboardingState>({ done: [], dismissed: false })
  const [expanded, setExpanded] = useState(true)

  useEffect(() => {
    const loaded = readOnboardingState(window.localStorage)
    setState(loaded)
    setExpanded(!onboardingComplete(loaded) && !loaded.dismissed)
  }, [])

  const persist = (next: OnboardingState) => {
    setState(next)
    writeOnboardingState(window.localStorage, next)
    if (onboardingComplete(next)) setExpanded(false)
  }

  const doneCount = useMemo(
    () => ONBOARDING_TIPS.filter((tip) => state.done.includes(tip.id)).length,
    [state],
  )

  if (state.dismissed && doneCount < ONBOARDING_TIPS.length) {
    return null
  }

  const complete = onboardingComplete(state)

  return (
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 10,
        background: '#141a24',
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}
        onClick={() => setExpanded((v) => !v)}
      >
        <GraduationCap size={15} style={{ color: '#ffd166' }} />
        <strong style={{ fontSize: 13, color: '#eef3f8', flex: 1 }}>
          Getting started with Miniforge {complete ? '— complete!' : `(${doneCount}/${ONBOARDING_TIPS.length})`}
        </strong>
        <button
          type="button"
          className="mf-btn"
          style={{ fontSize: 11, padding: '3px 8px' }}
          onClick={(e) => {
            e.stopPropagation()
            persist({ ...state, dismissed: true })
          }}
        >
          Dismiss
        </button>
        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </div>
      {expanded && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8 }}>
          {ONBOARDING_TIPS.map((tip) => {
            const done = state.done.includes(tip.id)
            return (
              <div
                key={tip.id}
                style={{
                  border: done ? '1px solid rgba(126,231,135,0.35)' : '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 10,
                  background: done ? 'rgba(126,231,135,0.06)' : '#101620',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  opacity: done ? 0.85 : 1,
                  cursor: 'pointer',
                }}
                onClick={() => !done && persist(markTipDone(state, tip.id))}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {done ? (
                    <CheckCircle2 size={14} style={{ color: '#7ee787', flexShrink: 0 }} />
                  ) : (
                    <Circle size={14} style={{ color: '#64748b', flexShrink: 0 }} />
                  )}
                  <strong style={{ fontSize: 12.5, color: done ? '#7ee787' : '#eef3f8' }}>{tip.title}</strong>
                </div>
                <p style={{ margin: 0, fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.45 }}>{tip.detail}</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      padding: '2px 7px',
                      borderRadius: 99,
                      background: 'rgba(255,255,255,0.06)',
                      color: AREA_COLORS[tip.area] || '#8b9bb0',
                    }}
                  >
                    {tip.hint || tip.area}
                  </span>
                  {!done && <span style={{ fontSize: 10, color: '#64748b' }}>click to mark done</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
