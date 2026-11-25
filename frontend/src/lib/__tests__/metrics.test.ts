import { describe, it, expect } from 'vitest'
import { parseMetricsLine } from '../metrics'

describe('parseMetricsLine', () => {
  it('parses plain line', () => {
    expect(parseMetricsLine('@trace ram=48.2 heap=31.0 cpu=12.5')).toEqual({
      ram: 48.2,
      heap: 31.0,
      cpu: 12.5,
    })
  })

  it('parses line with log prefix', () => {
    expect(parseMetricsLine('I (1234) main: @trace ram=10 heap=20 cpu=30')).toEqual({
      ram: 10,
      heap: 20,
      cpu: 30,
    })
  })

  it('computes percents from raw byte keys', () => {
    expect(parseMetricsLine('@trace ram_used=256 ram_total=512')).toEqual({
      ram: 50,
    })
    expect(parseMetricsLine('@trace heap_free=128 heap_total=512')).toEqual({
      heap: 75,
    })
  })

  it('prefers explicit keys over computed ones', () => {
    expect(parseMetricsLine('@trace ram=80 ram_used=1 ram_total=2')).toEqual({
      ram: 80,
    })
  })

  it('returns null for non-metric lines', () => {
    expect(parseMetricsLine('hello world')).toBeNull()
    expect(parseMetricsLine('')).toBeNull()
    expect(parseMetricsLine('@trace')).toBeNull()
  })

  it('ignores unknown keys', () => {
    expect(parseMetricsLine('@trace ram=10 unknown=99')).toEqual({
      ram: 10,
    })
  })
})
