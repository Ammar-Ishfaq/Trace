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

  it('parses ESP8266 TraceMonitor line', () => {
    const line = '@trace ram_used=40960 ram_total=81920 heap_free=45000 heap_total=60000 heap_max_block=40000 heap_frag=12 stack_free=1024 loop_hz=1234 loop_max_us=850 uptime_s=3600'
    const result = parseMetricsLine(line)
    expect(result).toEqual({
      ram: expect.closeTo(50, 0.1),
      heap: expect.closeTo(25, 0.1),
      extra: {
        heap_max_block: 40000,
        heap_frag: 12,
        stack_free: 1024,
        loop_hz: 1234,
        loop_max_us: 850,
        uptime_s: 3600,
      },
    })
  })

  it('parses ESP32 TraceMonitor line with loop metrics', () => {
    const line = '@trace ram_used=65432 ram_total=327680 heap_free=210000 heap_total=327680 heap_min_free=180000 heap_max_block=131072 stack_free=2048 loop_hz=1234 loop_max_us=420 uptime_s=3600'
    const result = parseMetricsLine(line)
    expect(result).toEqual({
      ram: expect.closeTo(20, 0.1),
      heap: expect.closeTo(35.9, 0.1),
      extra: {
        heap_min_free: 180000,
        heap_max_block: 131072,
        stack_free: 2048,
        loop_hz: 1234,
        loop_max_us: 420,
        uptime_s: 3600,
      },
    })
  })

  it('parses ESP32 TraceMonitor line without loop metrics', () => {
    const line = '@trace ram_used=65432 ram_total=327680 heap_free=210000 heap_total=327680 heap_min_free=180000 heap_max_block=131072 stack_free=2048 uptime_s=3600'
    const result = parseMetricsLine(line)
    expect(result).toEqual({
      ram: expect.closeTo(20, 0.1),
      heap: expect.closeTo(35.9, 0.1),
      extra: {
        heap_min_free: 180000,
        heap_max_block: 131072,
        stack_free: 2048,
        uptime_s: 3600,
      },
    })
  })
})
