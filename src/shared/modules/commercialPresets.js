// ─────────────────────────────────────────────────────────────────────────────
// Commercial product presets for the operator console at
// https://weehs.org/platform/.
//
// weehs.org sells six products. Five of them are slices of this suite; the
// sixth is the suite itself. The console still stores one boolean per registry
// module — these presets only fill that map in one click, and the operator can
// still flip any switch afterwards.
//
// An individual product turns its own modules on and every other standard
// module off. Leaving the rest on would sell Fire Marshal and still hand over
// permits. Add-ons are left alone: they are licensed separately, and a preset
// for a paid product is not a decision about ODIN.
// ─────────────────────────────────────────────────────────────────────────────
import { MODULES, ADDONS } from './registry'

export const COMMERCIAL_PRESETS = [
  {
    id: 'fire-marshal',
    label: 'Fire Marshal',
    plan: 'individual',
    modules: ['equipment', 'drills'],
  },
  {
    id: 'hecp',
    label: 'HECP LOTO',
    plan: 'individual',
    modules: ['loto'],
  },
  {
    id: 'ptw',
    label: 'Online Permit to Work',
    plan: 'individual',
    modules: ['ptw'],
  },
  {
    id: 'audit',
    label: 'ISO 45001 Auditor',
    plan: 'individual',
    modules: ['audit'],
  },
  {
    id: 'hira',
    label: 'HIRA',
    plan: 'individual',
    modules: ['hira'],
  },
  {
    id: 'suite',
    label: 'Full OHS Suite',
    plan: 'suite',
    modules: MODULES.map((m) => m.key),
  },
]

/**
 * Apply a commercial preset to a module map.
 *
 * Standard modules become exactly the preset's set. Add-on keys already on
 * `current` are copied through unchanged; an add-on missing from `current`
 * stays off, matching the opt-in default.
 */
export function applyCommercialPreset(current, presetId) {
  const preset = COMMERCIAL_PRESETS.find((p) => p.id === presetId)
  if (!preset) return current
  const on = new Set(preset.modules)
  const next = { ...(current || {}) }
  for (const m of MODULES) next[m.key] = on.has(m.key)
  for (const a of ADDONS) next[a.key] = current?.[a.key] === true
  return next
}
