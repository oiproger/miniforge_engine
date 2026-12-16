import { useState } from 'react'
import { FlaskConical, GripVertical, Plus } from 'lucide-react'
import { LAB_BLUEPRINTS, type LabBlueprintId } from './labBlueprints'

interface LabKitPanelProps {
  onSpawn: (id: LabBlueprintId) => void
  onOpenStudio?: () => void
}

export function LabKitPanel({ onSpawn, onOpenStudio }: LabKitPanelProps) {
  const [cat, setCat] = useState<'All' | 'Mechanics' | 'Electromagnetism' | 'Sensors' | '3D UI'>('All')
  const items = cat === 'All' ? LAB_BLUEPRINTS : LAB_BLUEPRINTS.filter((b) => b.category === cat)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '8px 12px', gap: 8, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {(['All', 'Mechanics', 'Electromagnetism', 'Sensors', '3D UI'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              style={{
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 11,
                border: cat === c ? '1px solid #38bdf8' : '1px solid var(--border, rgba(255,255,255,0.12))',
                background: cat === c ? 'rgba(56, 189, 248, 0.18)' : 'transparent',
                color: cat === c ? '#7dd3fc' : 'inherit',
                cursor: 'pointer',
              }}
            >
              {c}
            </button>
          ))}
          <span style={{ fontSize: 11, color: 'var(--muted, #94a3b8)', marginLeft: 6 }}>
            Drag onto 3D Viewport or click + Add — then press Play
          </span>
        </div>
        {onOpenStudio && (
          <button
            type="button"
            onClick={onOpenStudio}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, padding: '4px 10px' }}
          >
            <FlaskConical size={13} color="#38bdf8" />
            Open Oscilloscope Studio
          </button>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: 8,
          overflowY: 'auto',
          paddingBottom: 6,
        }}
      >
        {items.map((item) => (
          <div
            key={item.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('miniforge/lab-item', item.id)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 8,
              border: '1px solid var(--border, rgba(255,255,255,0.1))',
              background: 'rgba(255,255,255,0.03)',
              cursor: 'grab',
            }}
            title="Drag into 3D Scene or click + Add"
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <GripVertical size={13} style={{ opacity: 0.45, flexShrink: 0 }} />
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                <strong style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.title}
                </strong>
              </div>
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 6px',
                  borderRadius: 999,
                  background: 'rgba(56, 189, 248, 0.14)',
                  color: '#7dd3fc',
                  flexShrink: 0,
                }}
              >
                {item.badge}
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted, #94a3b8)', lineHeight: 1.35 }}>
              {item.description}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 2 }}>
              <span style={{ fontSize: 10, fontFamily: 'monospace', color: '#7dd3fc', opacity: 0.85 }}>
                {item.formula || item.category}
              </span>
              <button
                type="button"
                onClick={() => onSpawn(item.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  padding: '3px 8px',
                  cursor: 'pointer',
                }}
              >
                <Plus size={12} />
                Add
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
