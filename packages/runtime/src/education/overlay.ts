import type { EducationRuntime } from './index'

function triggerDownload(filename: string, content: string, mime: string) {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Interactive Play-mode / HTML5 Assignment HUD Overlay:
 * Displays live task checklist, score progress bar, hints, and 1-click report export.
 */
export function mountEduPlayOverlay(
  container: HTMLElement,
  edu: EducationRuntime,
  options?: { onSubmitWork?: () => void },
): { update: () => void; dispose: () => void } {
  if (typeof document === 'undefined' || !container) {
    return { update: () => {}, dispose: () => {} }
  }

  let collapsed = false
  const revealedHints = new Set<string>()
  const root = document.createElement('div')
  root.className = 'mf-edu-play-overlay'
  root.style.cssText =
    'position:absolute;top:56px;right:12px;width:300px;max-height:calc(100% - 110px);' +
    'display:flex;flex-direction:column;background:rgba(11,17,27,0.9);' +
    'border:1px solid rgba(56,189,248,0.4);border-radius:10px;color:#e2e8f0;' +
    'font-family:system-ui,-apple-system,sans-serif;font-size:12px;z-index:16;' +
    'backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(0,0,0,0.45);overflow:hidden;pointer-events:auto;'

  const header = document.createElement('div')
  header.style.cssText =
    'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px;' +
    'background:rgba(15,23,42,0.85);border-bottom:1px solid rgba(51,65,85,0.7);'

  const titleWrap = document.createElement('div')
  titleWrap.style.cssText = 'min-width:0;flex:1;'
  const titleEl = document.createElement('div')
  titleEl.style.cssText = 'font-weight:700;color:#38bdf8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
  const subEl = document.createElement('div')
  subEl.style.cssText = 'font-size:11px;color:#94a3b8;margin-top:2px;'
  const timerEl = document.createElement('div')
  timerEl.style.cssText = 'font-size:11px;font-family:monospace;font-weight:700;margin-top:3px;display:none;'
  titleWrap.append(titleEl, subEl, timerEl)

  const toggleBtn = document.createElement('button')
  toggleBtn.type = 'button'
  toggleBtn.textContent = '−'
  toggleBtn.style.cssText =
    'background:rgba(30,41,59,0.9);color:#e2e8f0;border:1px solid #334155;border-radius:6px;' +
    'width:24px;height:24px;cursor:pointer;font-weight:700;line-height:1;'
  toggleBtn.onclick = () => {
    collapsed = !collapsed
    body.style.display = collapsed ? 'none' : 'flex'
    toggleBtn.textContent = collapsed ? '+' : '−'
  }
  header.append(titleWrap, toggleBtn)

  const barWrap = document.createElement('div')
  barWrap.style.cssText = 'height:4px;background:#1e293b;width:100%;'
  const barFill = document.createElement('div')
  barFill.style.cssText = 'height:100%;width:0%;background:#38bdf8;transition:width .25s ease;'
  barWrap.appendChild(barFill)

  const body = document.createElement('div')
  body.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:8px 10px;overflow:auto;'

  const listEl = document.createElement('div')
  listEl.style.cssText = 'display:flex;flex-direction:column;gap:6px;'

  const actionsEl = document.createElement('div')
  actionsEl.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;padding-top:6px;border-top:1px solid rgba(51,65,85,0.6);'

  const mkBtn = (label: string, onClick: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.style.cssText =
      'flex:1;padding:4px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;' +
      'color:#e2e8f0;font-size:11px;cursor:pointer;white-space:nowrap;'
    b.onclick = (e) => {
      e.stopPropagation()
      onClick()
    }
    return b
  }

  if (options?.onSubmitWork) {
    const submitBtn = mkBtn('Submit (.mfsub)', () => {
      options.onSubmitWork?.()
    })
    submitBtn.style.background = '#059669'
    submitBtn.style.borderColor = '#10b981'
    submitBtn.style.color = '#ffffff'
    submitBtn.style.fontWeight = '600'
    actionsEl.append(submitBtn)
  }
  actionsEl.append(
    mkBtn('HTML Report', () => {
      const html = edu.exportReportHTML()
      if (html) triggerDownload('miniforge-edu-report.html', html, 'text/html')
    }),
    mkBtn('JSON', () => {
      const json = edu.exportReportJSON()
      if (json) triggerDownload('miniforge-edu-report.json', json, 'application/json')
    }),
    mkBtn('Reset', () => {
      revealedHints.clear()
      edu.reset()
      render()
    }),
  )

  body.append(listEl, actionsEl)
  root.append(header, barWrap, body)
  container.appendChild(root)

  let lastSig = ''

  const render = () => {
    const p = edu.getProgress()
    if (!p) {
      root.style.display = 'none'
      return
    }
    root.style.display = 'flex'
    const remInt = p.remainingSec !== undefined ? Math.ceil(p.remainingSec) : -1
    const sig = `${p.assignmentId}:${p.earnedPoints}:${p.completedCount}:${p.passed}:${remInt}:${Boolean(p.timeExpired)}:${p.hintsUsedTotal}:${[...revealedHints].join(',')}:${p.tasks.map((t) => `${t.completed}:${t.observedValue}`).join('|')}`
    if (sig === lastSig) return
    lastSig = sig

    titleEl.textContent = p.assignmentTitle
    subEl.textContent = `${p.earnedPoints}/${p.maxPoints} pts (${p.scorePercent}%) · ${p.passed ? 'PASSED' : 'In Progress'}`
    barFill.style.width = `${Math.min(100, p.scorePercent)}%`
    barFill.style.background = p.passed ? '#22c55e' : p.timeExpired ? '#ef4444' : '#38bdf8'
    if (p.timeLimitSec && p.timeLimitSec > 0 && p.remainingSec !== undefined) {
      timerEl.style.display = 'block'
      if (p.timeExpired) {
        timerEl.style.color = '#f87171'
        timerEl.textContent = '⏱ 00:00 · TIME UP'
      } else {
        const secs = Math.max(0, Math.ceil(p.remainingSec))
        const mm = String(Math.floor(secs / 60)).padStart(2, '0')
        const ss = String(secs % 60).padStart(2, '0')
        timerEl.style.color = secs <= 60 ? '#fbbf24' : '#38bdf8'
        timerEl.textContent = `⏱ ${mm}:${ss} remaining`
      }
    } else {
      timerEl.style.display = 'none'
    }

    listEl.textContent = ''
    const assignment = edu.getAssignment()
    for (const t of p.tasks) {
      const taskDef = assignment?.tasks.find((x) => x.id === t.taskId)
      const row = document.createElement('div')
      row.style.cssText =
        `padding:6px 8px;border-radius:7px;border:1px solid ${t.completed ? 'rgba(34,197,94,0.45)' : 'rgba(51,65,85,0.7)'};` +
        `background:${t.completed ? 'rgba(34,197,94,0.1)' : 'rgba(15,23,42,0.75)'};`

      const top = document.createElement('div')
      top.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:6px;'
      const name = document.createElement('div')
      name.style.cssText = `font-weight:600;color:${t.completed ? '#4ade80' : '#f1f5f9'};`
      name.textContent = `${t.completed ? '✓ ' : '○ '}${t.title}`
      const pts = document.createElement('span')
      pts.style.cssText = 'font-size:10px;color:#94a3b8;white-space:nowrap;'
      pts.textContent = `${t.earnedPoints}/${t.points}`
      top.append(name, pts)
      row.appendChild(top)

      if (t.observedValue !== undefined) {
        const obs = document.createElement('div')
        obs.style.cssText = 'font-size:11px;color:#94a3b8;margin-top:2px;'
        obs.textContent = `Measured: ${String(t.observedValue)}`
        row.appendChild(obs)
      }

      if (!t.completed && taskDef?.hint) {
        if (revealedHints.has(t.taskId)) {
          const hintBox = document.createElement('div')
          hintBox.style.cssText = 'font-size:11px;color:#fde68a;margin-top:4px;padding:4px 6px;background:rgba(245,158,11,0.12);border-radius:5px;'
          hintBox.textContent = `Hint: ${taskDef.hint}`
          row.appendChild(hintBox)
        } else {
          const hintBtn = document.createElement('button')
          hintBtn.type = 'button'
          hintBtn.textContent = 'Show Hint'
          hintBtn.style.cssText =
            'margin-top:4px;padding:2px 6px;font-size:10px;border-radius:5px;border:1px solid rgba(245,158,11,0.45);' +
            'background:rgba(245,158,11,0.12);color:#fde68a;cursor:pointer;'
          hintBtn.onclick = (e) => {
            e.stopPropagation()
            edu.useHint(t.taskId)
            revealedHints.add(t.taskId)
            render()
          }
          row.appendChild(hintBtn)
        }
      }
      listEl.appendChild(row)
    }
  }

  render()
  return {
    update: render,
    dispose: () => {
      root.remove()
    },
  }
}
