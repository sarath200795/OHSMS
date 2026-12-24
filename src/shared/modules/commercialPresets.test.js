import { describe, expect, it } from 'vitest'
import { MODULES, ADDONS } from './registry'
import { normalizeEntitlement } from './entitlements'
import { COMMERCIAL_PRESETS, applyCommercialPreset } from './commercialPresets'

describe('commercial presets', () => {
  it('names the six products sold on weehs.org', () => {
    expect(COMMERCIAL_PRESETS.map((p) => p.id)).toEqual([
      'fire-marshal',
      'hecp',
      'ptw',
      'audit',
      'hira',
      'suite',
    ])
  })

  it('turns on only Fire Marshal modules and leaves add-ons alone', () => {
    const start = { ...normalizeEntitlement(null), odin: true }
    const next = applyCommercialPreset(start, 'fire-marshal')
    expect(next.equipment).toBe(true)
    expect(next.drills).toBe(true)
    expect(next.loto).toBe(false)
    expect(next.ptw).toBe(false)
    expect(next.hira).toBe(false)
    expect(next.audit).toBe(false)
    expect(next.incidents).toBe(false)
    expect(next.odin).toBe(true)
  })

  it('turns every standard module on for the full suite', () => {
    const start = Object.fromEntries(MODULES.map((m) => [m.key, false]))
    const next = applyCommercialPreset(start, 'suite')
    expect(MODULES.every((m) => next[m.key] === true)).toBe(true)
    expect(ADDONS.every((a) => next[a.key] === false)).toBe(true)
  })

  it('returns the current map when the preset is unknown', () => {
    const start = normalizeEntitlement(null)
    expect(applyCommercialPreset(start, 'not-a-product')).toBe(start)
  })
})
