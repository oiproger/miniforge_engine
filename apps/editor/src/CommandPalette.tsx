import { useEffect, useMemo, useRef, useState } from 'react'
import { Command as CommandIcon, CornerDownLeft, Search } from 'lucide-react'

export interface EditorCommand {
  id: string
  label: string
  hint?: string
  keywords?: string
  run: () => void
}

/**
 * Unified command palette (Ctrl+K / Cmd+K): fuzzy-lite filter over editor commands,
 * arrow-key navigation, Enter to run, Escape to close.
 */
export function CommandPalette({
  open,
  commands,
  onClose,
}: {
  open: boolean
  commands: EditorCommand[]
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    const terms = q.split(/\s+/)
    return commands.filter((c) => {
      const hay = (c.label + ' ' + (c.keywords ?? '')).toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
  }, [commands, query])

  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, filtered.length - 1)))
  }, [filtered.length])

  useEffect(() => {
    const el = listRef.current?.children[index] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [index])

  if (!open) return null

  const run = (c: EditorCommand) => {
    onClose()
    c.run()
  }

  return (
    <div
      className="dismiss palette-dismiss"
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="command-palette" role="dialog" aria-label="Command palette">
        <label className="palette-search">
          <Search size={14} />
          <input
            autoFocus
            aria-label="Search commands"
            placeholder="Search commands… (save, play, snap, dock…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(i + 1, filtered.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                if (filtered[index]) run(filtered[index])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              }
            }}
          />
          <span className="palette-esc">Esc</span>
        </label>
        <div className="palette-list" ref={listRef}>
          {filtered.map((c, i) => (
            <button
              key={c.id}
              className={'palette-item' + (i === index ? ' active' : '')}
              onMouseEnter={() => setIndex(i)}
              onClick={() => run(c)}
            >
              <CommandIcon size={13} />
              <span className="palette-label">{c.label}</span>
              {c.hint && <small>{c.hint}</small>}
              {i === index && <CornerDownLeft size={12} />}
            </button>
          ))}
          {!filtered.length && <div className="palette-empty">No matching commands</div>}
        </div>
      </div>
    </div>
  )
}
