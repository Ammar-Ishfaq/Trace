export interface MetricsResult {
  ram?: number
  heap?: number
  cpu?: number
  extra?: Record<string, number>
}

export function parseMetricsLine(line: string): MetricsResult | null {
  const idx = line.indexOf('@trace')
  if (idx === -1) return null
  const payload = line.slice(idx + '@trace'.length).trim()
  if (!payload) return null

  const result: MetricsResult = {}
  const raw: Record<string, number> = {}

  const tokens = payload.split(/\s+/)
  for (const token of tokens) {
    const eq = token.indexOf('=')
    if (eq === -1) continue
    const key = token.slice(0, eq)
    const valStr = token.slice(eq + 1)
    const val = parseFloat(valStr)
    if (Number.isNaN(val)) continue

    if (key === 'ram' || key === 'heap' || key === 'cpu') {
      result[key] = val
    } else {
      raw[key] = val
    }
  }

  if (result.ram == null && raw.ram_used != null && raw.ram_total != null && raw.ram_total > 0) {
    result.ram = (raw.ram_used / raw.ram_total) * 100
  }
  if (result.heap == null && raw.heap_free != null && raw.heap_total != null && raw.heap_total > 0) {
    result.heap = (1 - raw.heap_free / raw.heap_total) * 100
  }

  if (result.ram == null && result.heap == null && result.cpu == null) {
    return null
  }

  const extraKeys = [
    'heap_min_free',
    'heap_max_block',
    'heap_frag',
    'stack_free',
    'loop_hz',
    'loop_max_us',
    'uptime_s',
  ]
  const extra: Record<string, number> = {}
  for (const k of extraKeys) {
    if (raw[k] != null) {
      extra[k] = raw[k]
    }
  }
  if (Object.keys(extra).length > 0) {
    result.extra = extra
  }

  return result
}
