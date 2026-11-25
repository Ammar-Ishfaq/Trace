import React, { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { getElfForDevice } from '../storage/db'
import { analyzeMemory, type MemmapResult, type MemmapRegion } from '../lib/memmap'

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${n} B`
}

function progressColor(pct: number): string {
  if (pct >= 90) return 'var(--danger)'
  if (pct >= 75) return 'var(--warning)'
  return 'var(--accent)'
}

type TabKey = 'functions' | 'variables'

export const MemoryMap: React.FC = () => {
  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)
  const elfVersion = useAppStore((s) => s.elfVersion)
  const [result, setResult] = useState<MemmapResult | null>(null)
  const [hasElf, setHasElf] = useState(false)
  const [expandedRegions, setExpandedRegions] = useState<Set<string>>(new Set())
  const [activeTab, setActiveTab] = useState<TabKey>('functions')
  const [showAll, setShowAll] = useState(false)
  const [sizes, setSizes] = useState<Record<string, number>>({})

  // Load saved sizes from localStorage when device changes
  useEffect(() => {
    if (!selectedDeviceId) {
      setSizes({})
      return
    }
    const next: Record<string, number> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith(`trace_memsize_${selectedDeviceId}_`)) {
        const regionName = key.slice(`trace_memsize_${selectedDeviceId}_`.length)
        const val = Number(localStorage.getItem(key))
        if (!Number.isNaN(val) && val > 0) {
          next[regionName] = val * 1024
        }
      }
    }
    setSizes(next)
  }, [selectedDeviceId])

  useEffect(() => {
    let cancelled = false
    setResult(null)
    setHasElf(false)
    if (!selectedDeviceId) return

    getElfForDevice(selectedDeviceId).then((elf) => {
      if (cancelled) return
      if (!elf) {
        setHasElf(false)
        return
      }
      setHasElf(true)
      try {
        const buf = elf.data.buffer.slice(elf.data.byteOffset, elf.data.byteOffset + elf.data.byteLength) as ArrayBuffer
        const parsed = analyzeMemory(buf)
        if (!cancelled) setResult(parsed)
      } catch (e) {
        if (!cancelled) {
          setResult({
            arch: 'Error',
            regions: [],
            totals: { flashBytes: 0, ramBytes: 0 },
            topFunctions: [],
            topVariables: [],
            warnings: [(e as Error).message],
          })
        }
      }
    })

    return () => { cancelled = true }
  }, [selectedDeviceId, elfVersion])

  const toggleRegion = (name: string) => {
    setExpandedRegions((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const handleSizeChange = (regionName: string, kb: string) => {
    if (!selectedDeviceId) return
    const num = Number(kb)
    if (Number.isNaN(num) || num <= 0) return
    const key = `trace_memsize_${selectedDeviceId}_${regionName}`
    localStorage.setItem(key, String(num))
    setSizes((prev) => ({ ...prev, [regionName]: num * 1024 }))
  }

  const regionsWithTotals: MemmapRegion[] = useMemo(() => {
    if (!result) return []
    return result.regions.map((r) => {
      if (r.totalBytes !== undefined) return r
      const saved = sizes[r.name]
      if (saved) return { ...r, totalBytes: saved }
      return r
    })
  }, [result, sizes])

  if (!selectedDeviceId) return null

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          Memory Map
          <span className="badge badge-muted">from .elf · static</span>
        </div>
      </div>

      {!hasElf ? (
        <div className="empty-state">
          Load the device .elf in Debug Symbols to see flash and RAM usage. Works for any board, no firmware change needed.
        </div>
      ) : !result ? (
        <div className="empty-state">Analyzing…</div>
      ) : (
        <div className="flex flex-col" style={{ gap: 12 }}>
          {/* Regions */}
          {regionsWithTotals.map((region) => {
            // real percentage (may exceed 100% when the firmware does not fit); the bar is capped
            const pct = region.totalBytes ? Math.round((region.usedBytes / region.totalBytes) * 100) : undefined
            return (
              <div key={region.name}>
                <div
                  className="flex justify-between items-center"
                  style={{ fontSize: 13, cursor: 'pointer' }}
                  onClick={() => toggleRegion(region.name)}
                >
                  <span style={{ fontWeight: 600 }}>{region.name}</span>
                  <span className="muted">
                    {formatBytes(region.usedBytes)}
                    {region.totalBytes !== undefined ? (
                      <>
                        {' '}/ {region.approximate ? '≈' : ''}{formatBytes(region.totalBytes)}
                        {pct !== undefined && (
                          <span style={{ color: pct > 100 ? 'var(--danger)' : undefined, fontWeight: pct > 100 ? 600 : undefined }}>
                            {' '}({pct}%{pct > 100 ? ' - does not fit' : ''})
                          </span>
                        )}
                      </>
                    ) : (
                      ''
                    )}
                  </span>
                </div>
                {region.totalBytes !== undefined && pct !== undefined ? (
                  <div className="progress mt-2">
                    <div
                      className="progress-bar"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        background: progressColor(pct),
                      }}
                    />
                  </div>
                ) : region.noTotal ? null : (
                  <div className="flex items-center mt-2" style={{ gap: 8 }}>
                    <input
                      type="number"
                      className="input"
                      placeholder="Total"
                      title={`Total ${region.name} size of your chip in KB (e.g. 2 for 2 KB RAM)`}
                      style={{ width: 90, fontSize: 12 }}
                      min={1}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleSizeChange(region.name, (e.target as HTMLInputElement).value)
                        }
                      }}
                      onBlur={(e) => handleSizeChange(region.name, e.target.value)}
                    />
                    <span className="muted" style={{ fontSize: 11 }}>KB total (from the datasheet)</span>
                  </div>
                )}
                {expandedRegions.has(region.name) && (
                  <div className="mt-2" style={{ paddingLeft: 8 }}>
                    {region.sections.map((sec) => (
                      <div
                        key={sec.name}
                        className="flex justify-between"
                        style={{ fontSize: 12, lineHeight: 1.6 }}
                      >
                        <span className="mono">{sec.name}</span>
                        <span className="muted">{formatBytes(sec.size)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}

          {/* Tabs */}
          <div className="flex" style={{ gap: 8, marginTop: 4 }}>
            <button
              className={`btn btn-sm ${activeTab === 'functions' ? 'btn-secondary' : ''}`}
              style={{
                borderColor: activeTab === 'functions' ? 'var(--border)' : 'transparent',
                background: activeTab === 'functions' ? 'var(--surface-2)' : 'transparent',
              }}
              onClick={() => setActiveTab('functions')}
            >
              Largest functions
            </button>
            <button
              className={`btn btn-sm ${activeTab === 'variables' ? 'btn-secondary' : ''}`}
              style={{
                borderColor: activeTab === 'variables' ? 'var(--border)' : 'transparent',
                background: activeTab === 'variables' ? 'var(--surface-2)' : 'transparent',
              }}
              onClick={() => setActiveTab('variables')}
            >
              Largest variables
            </button>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {activeTab === 'functions' ? (
                    <>
                      <th>Name</th>
                      <th style={{ width: 70 }}>Size</th>
                    </>
                  ) : (
                    <>
                      <th>Name</th>
                      <th style={{ width: 70 }}>Size</th>
                      <th style={{ width: 90 }}>Region</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {activeTab === 'functions'
                  ? result.topFunctions.slice(0, showAll ? 20 : 10).map((item, i) => (
                      <tr key={i}>
                        <td className="mono" style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</td>
                        <td>{formatBytes(item.size)}</td>
                      </tr>
                    ))
                  : result.topVariables.slice(0, showAll ? 20 : 10).map((item, i) => (
                      <tr key={i}>
                        <td className="mono" style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</td>
                        <td>{formatBytes(item.size)}</td>
                        <td>{item.region}</td>
                      </tr>
                    ))}
                {(activeTab === 'functions' ? result.topFunctions : result.topVariables).length === 0 && (
                  <tr>
                    <td colSpan={activeTab === 'functions' ? 2 : 3} className="muted" style={{ textAlign: 'center', padding: 12 }}>
                      No data
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {(activeTab === 'functions' ? result.topFunctions : result.topVariables).length > 10 && (
            <button
              className="btn btn-sm"
              style={{ alignSelf: 'flex-start', fontSize: 12 }}
              onClick={() => setShowAll((s) => !s)}
            >
              {showAll ? 'Show 10' : 'Show 20'}
            </button>
          )}

          {/* Footer note */}
          <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
            Static usage at build time (code, constants, globals). Live heap/stack usage comes from @trace lines in Resource Usage.
          </div>

          {/* Warnings */}
          {result.warnings.map((w) => (
            <div key={w} className="muted" style={{ fontSize: 12 }}>
              ⚠ {w}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
