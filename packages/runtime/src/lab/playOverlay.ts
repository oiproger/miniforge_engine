import type { LabRuntime } from './index'

export interface LabPlayOverlayHandle {
  update(): void
  dispose(): void
}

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
 * Mounts an interactive live Oscilloscope + 3D Apparatus Parameter Control HUD
 * inside Play and exported HTML5 games whenever Virtual Lab mode is enabled
 * or labSensor / labApparatus entities exist.
 */
export function mountLabPlayOverlay(
  container: HTMLElement,
  lab: LabRuntime,
): LabPlayOverlayHandle {
  if (typeof document === 'undefined') {
    return { update() {}, dispose() {} }
  }

  let collapsed = false
  let controlsCollapsed = false
  let lastDraw = 0
  let builtApparatusKey = ''

  if (getComputedStyle(container).position === 'static') {
    container.style.position = 'relative'
  }

  // --- 1. Bottom-Left: Live Oscilloscope HUD ---
  const root = document.createElement('div')
  root.className = 'mf-lab-play-overlay'
  Object.assign(root.style, {
    position: 'absolute',
    left: '12px',
    bottom: '12px',
    zIndex: '42',
    width: '360px',
    maxWidth: 'calc(100% - 24px)',
    background: 'rgba(13, 17, 23, 0.9)',
    backdropFilter: 'blur(8px)',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: '10px',
    color: '#e6edf3',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    fontSize: '11px',
    boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
    pointerEvents: 'auto',
    userSelect: 'none',
    overflow: 'hidden',
  })

  const header = document.createElement('div')
  Object.assign(header.style, {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '6px',
    padding: '6px 9px',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
    background: 'rgba(56, 189, 248, 0.1)',
  })

  const titleEl = document.createElement('span')
  titleEl.style.fontWeight = '600'
  titleEl.style.color = '#7dd3fc'
  titleEl.textContent = 'Virtual Lab Scope'

  const controls = document.createElement('div')
  Object.assign(controls.style, { display: 'flex', gap: '4px', alignItems: 'center' })

  const mkBtn = (label: string, onClick: () => void, accent = false) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    Object.assign(b.style, {
      border: '1px solid rgba(255,255,255,0.16)',
      background: accent ? 'rgba(2, 132, 199, 0.55)' : 'rgba(255,255,255,0.07)',
      color: '#f0f6fc',
      borderRadius: '5px',
      padding: '2px 6px',
      fontSize: '10px',
      cursor: 'pointer',
    })
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      onClick()
    })
    return b
  }

  const recBtn = mkBtn(lab.isRecording() ? 'Stop' : 'Rec', () => {
    if (lab.isRecording()) lab.stopRecording()
    else lab.startRecording(false)
    syncButtons()
  }, true)

  const markBtn = mkBtn('Mark', () => {
    lab.addAnnotation(`Mark @ ${lab.getTime().toFixed(2)}s`)
  })

  const clearBtn = mkBtn('Clear', () => {
    lab.clearData()
  })

  const csvBtn = mkBtn('CSV', () => {
    triggerDownload('lab-measurements.csv', lab.exportCSV(), 'text/csv;charset=utf-8')
  })

  const jsonBtn = mkBtn('JSON', () => {
    triggerDownload('lab-report.json', lab.exportJSON(), 'application/json;charset=utf-8')
  })

  const toggleBtn = mkBtn('−', () => {
    collapsed = !collapsed
    body.style.display = collapsed ? 'none' : 'block'
    toggleBtn.textContent = collapsed ? '+' : '−'
    root.style.width = collapsed ? 'auto' : '360px'
  })

  controls.append(recBtn, markBtn, clearBtn, csvBtn, jsonBtn, toggleBtn)
  header.append(titleEl, controls)

  const body = document.createElement('div')
  body.style.padding = '8px'

  const canvas = document.createElement('canvas')
  canvas.width = 344
  canvas.height = 128
  Object.assign(canvas.style, {
    width: '100%',
    height: '128px',
    display: 'block',
    borderRadius: '6px',
    background: '#090d14',
    border: '1px solid rgba(255,255,255,0.08)',
  })

  const legend = document.createElement('div')
  Object.assign(legend.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px 10px',
    marginTop: '6px',
    fontSize: '10px',
    color: '#cbd5e1',
  })

  body.append(canvas, legend)
  root.append(header, body)
  container.appendChild(root)

  // --- 2. Top-Left: Live 3D Apparatus Parameter Controls (auto-shown if labApparatus exists) ---
  const paramPanel = document.createElement('div')
  paramPanel.className = 'mf-lab-param-panel'
  Object.assign(paramPanel.style, {
    position: 'absolute',
    left: '12px',
    top: '12px',
    zIndex: '42',
    width: '260px',
    maxHeight: '52%',
    display: 'none',
    flexDirection: 'column',
    background: 'rgba(13, 17, 23, 0.9)',
    backdropFilter: 'blur(8px)',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: '10px',
    color: '#e6edf3',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    fontSize: '11px',
    boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
    pointerEvents: 'auto',
    userSelect: 'none',
    overflow: 'hidden',
  })

  const paramHead = document.createElement('div')
  Object.assign(paramHead.style, {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '6px',
    padding: '6px 9px',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
    background: 'rgba(56, 189, 248, 0.1)',
  })
  const paramTitle = document.createElement('span')
  paramTitle.style.fontWeight = '600'
  paramTitle.style.color = '#7dd3fc'
  paramTitle.textContent = 'Experiment Controls'

  const paramActions = document.createElement('div')
  Object.assign(paramActions.style, { display: 'flex', gap: '4px' })
  const resetAllBtn = mkBtn('Reset', () => {
    lab.resetApparatus()
    lab.clearData()
  })
  const toggleParamBtn = mkBtn('−', () => {
    controlsCollapsed = !controlsCollapsed
    paramBody.style.display = controlsCollapsed ? 'none' : 'flex'
    toggleParamBtn.textContent = controlsCollapsed ? '+' : '−'
  })
  paramActions.append(resetAllBtn, toggleParamBtn)
  paramHead.append(paramTitle, paramActions)

  const paramBody = document.createElement('div')
  Object.assign(paramBody.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '8px 10px',
    overflowY: 'auto',
  })

  paramPanel.append(paramHead, paramBody)
  container.appendChild(paramPanel)

  const syncApparatusControls = () => {
    const list = lab.listApparatus()
    if (!list.length) {
      paramPanel.style.display = 'none'
      builtApparatusKey = ''
      return
    }
    paramPanel.style.display = 'flex'
    const key = list.map((a) => `${a.entityId}:${a.preset}`).join('|')
    if (key === builtApparatusKey) return
    builtApparatusKey = key
    paramBody.innerHTML = ''

    for (const app of list) {
      const card = document.createElement('div')
      Object.assign(card.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        padding: '7px 8px',
        borderRadius: '7px',
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.08)',
      })

      const rowHead = document.createElement('div')
      Object.assign(rowHead.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'center' })
      const nameEl = document.createElement('strong')
      nameEl.textContent = app.entityName
      nameEl.style.fontSize = '11px'
      const runBtn = mkBtn(app.running ? 'Pause' : 'Run', () => {
        const current = lab.listApparatus().find((x) => x.entityId === app.entityId)
        const nextRun = !(current?.running ?? true)
        lab.setApparatusRunning(app.entityId, nextRun)
        runBtn.textContent = nextRun ? 'Pause' : 'Run'
      })
      rowHead.append(nameEl, runBtn)
      card.appendChild(rowHead)

      for (const pDef of app.meta.params) {
        const wrap = document.createElement('label')
        Object.assign(wrap.style, { display: 'flex', flexDirection: 'column', gap: '2px' })
        const top = document.createElement('div')
        Object.assign(top.style, { display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#cbd5e1' })
        const lbl = document.createElement('span')
        lbl.textContent = pDef.label
        const valSpan = document.createElement('span')
        valSpan.style.fontFamily = 'monospace'
        valSpan.style.color = '#7dd3fc'
        const initVal = app.params[pDef.key] ?? pDef.defaultValue
        valSpan.textContent = `${initVal} ${pDef.unit}`
        top.append(lbl, valSpan)

        const input = document.createElement('input')
        input.type = 'range'
        input.min = String(pDef.min)
        input.max = String(pDef.max)
        input.step = String(pDef.step)
        input.value = String(initVal)
        input.style.width = '100%'
        input.addEventListener('input', () => {
          const v = Number(input.value)
          valSpan.textContent = `${v} ${pDef.unit}`
          lab.setApparatusParam(app.entityId, pDef.key, v)
        })
        wrap.append(top, input)
        card.appendChild(wrap)
      }
      paramBody.appendChild(card)
    }
  }

  const syncButtons = () => {
    const rec = lab.isRecording()
    recBtn.textContent = rec ? '● Stop' : 'Rec'
    recBtn.style.background = rec ? 'rgba(220, 38, 38, 0.7)' : 'rgba(2, 132, 199, 0.55)'
  }
  syncButtons()

  const drawScope = () => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)'
    ctx.lineWidth = 1
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }
    for (let i = 1; i < 6; i++) {
      const x = (w / 6) * i
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }

    const channels = lab.listChannels()
    if (!channels.length) {
      ctx.fillStyle = '#64748b'
      ctx.font = '11px system-ui, sans-serif'
      ctx.fillText('Drop a Lab Apparatus or Sensor into the scene...', 12, h / 2)
      legend.innerHTML = ''
      return
    }

    let minV = Infinity
    let maxV = -Infinity
    let minT = Infinity
    let maxT = -Infinity
    const allSeries = channels.map((ch) => {
      const pts = lab.getSeries(ch.id, 240)
      for (const p of pts) {
        if (p.v < minV) minV = p.v
        if (p.v > maxV) maxV = p.v
        if (p.t < minT) minT = p.t
        if (p.t > maxT) maxT = p.t
      }
      return { ch, pts }
    })

    if (!Number.isFinite(minV)) {
      minV = -1
      maxV = 1
      minT = 0
      maxT = 1
    }
    if (Math.abs(maxV - minV) < 1e-4) {
      minV -= 1
      maxV += 1
    }
    const padV = (maxV - minV) * 0.12
    minV -= padV
    maxV += padV
    const spanT = Math.max(0.001, maxT - minT)

    for (const { ch, pts } of allSeries) {
      if (pts.length < 2) continue
      ctx.strokeStyle = ch.color || '#38bdf8'
      ctx.lineWidth = 1.75
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        const x = ((pts[i].t - minT) / spanT) * (w - 8) + 4
        const y = h - 6 - ((pts[i].v - minV) / (maxV - minV)) * (h - 12)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }

    ctx.fillStyle = 'rgba(148,163,184,0.85)'
    ctx.font = '9px monospace'
    ctx.fillText(maxV.toFixed(2), 4, 11)
    ctx.fillText(minV.toFixed(2), 4, h - 4)

    legend.innerHTML = allSeries
      .map(({ ch }) => {
        const latest = lab.getLatest(ch.id)
        const valStr = latest === null ? '—' : latest.toFixed(2)
        const unit = ch.unit ? ` ${ch.unit}` : ''
        return `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:7px;height:7px;border-radius:50%;background:${ch.color};display:inline-block;"></span><span>${ch.label}: <b>${valStr}${unit}</b></span></span>`
      })
      .join('')
  }

  return {
    update() {
      syncButtons()
      syncApparatusControls()
      if (collapsed) return
      const now = performance.now()
      if (now - lastDraw < 50) return
      lastDraw = now
      titleEl.textContent = `Virtual Lab Scope (${lab.getTime().toFixed(1)}s)`
      drawScope()
    },
    dispose() {
      root.remove()
      paramPanel.remove()
    },
  }
}
