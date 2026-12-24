// ─────────────────────────────────────────────────────────────────────────────
// Platform console — which modules each organization may see and use.
//
// Reachable only by an account holding /platformAdmins/{uid}, a document no
// client operation can write. Every organization on the platform is listed;
// selecting one shows the full module registry with a switch against each.
//
// The page is deliberately a draft-then-save, not a live toggle. Switching a
// module off removes it from every screen of a running tenant the instant it is
// written, and an accidental brush against a switch is not an intention. The
// unsaved state is visible, discardable, and named.
//
// Post-payment fields live on the same document as the module map so a replica
// of this console writes the same record. They are a ledger for the operator:
// billingStatus does not itself hide a module. The switches do.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { toastCaught } from '../../shared/lib/toastCaught'
import { isPermissionDenied } from '../../shared/lib/permissionDenied'
import {
  Building2,
  Check,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useAuth } from '../../shared/auth/AuthContext'
import { listOrganizations } from '../../shared/org/orgData'
import { MODULES, ADDONS } from '../../shared/modules/registry'
import {
  ALL_MODULE_KEYS,
  BILLING_PLANS,
  BILLING_STATUSES,
  disabledKeys,
  normalizeBilling,
  normalizeEntitlement,
  resetEntitlement,
  sameBilling,
  saveEntitlement,
  subscribeAllEntitlements,
} from '../../shared/modules/entitlements'
import { COMMERCIAL_PRESETS, applyCommercialPreset } from '../../shared/modules/commercialPresets'
import {
  PageHeader,
  Card,
  Button,
  Input,
  Select,
  Textarea,
  Field,
  Badge,
  SkeletonCard,
  EmptyState,
  ModuleMark,
} from '../../shared/ui'

const TOTAL = ALL_MODULE_KEYS.length

const PLAN_LABEL = {
  individual: 'Individual apps',
  suite: 'Full OHS Suite',
  trial: 'Trial',
  custom: 'Custom',
}

const STATUS_LABEL = {
  active: 'Active',
  pending_payment: 'Pending payment',
  trial: 'Trial',
  suspended: 'Suspended',
  expired: 'Expired',
}

/** Two maps agree on every known key. */
function sameMap(a, b) {
  return ALL_MODULE_KEYS.every((k) => (a?.[k] !== false) === (b?.[k] !== false))
}

export default function ModuleAccess() {
  const { user, profile } = useAuth()

  const [orgs, setOrgs] = useState(null) // null = still loading
  const [ents, setEnts] = useState({})
  const [entsReady, setEntsReady] = useState(false)
  const [loadError, setLoadError] = useState('')

  const [selected, setSelected] = useState('')
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')

  // The organization list comes from /orgIndex — the same public lookup the
  // signup screen uses — because /organizations is readable only by its own
  // members, and the operator of the platform is a member of at most one.
  useEffect(() => {
    let live = true
    listOrganizations()
      .then((list) => live && setOrgs(list))
      .catch((err) => {
        if (!live) return
        setOrgs([])
        if (!isPermissionDenied(err)) {
          setLoadError(err?.message || 'Could not load the organization list.')
        }
      })
    return () => {
      live = false
    }
  }, [])

  useEffect(
    () =>
      subscribeAllEntitlements(
        (map) => {
          setEnts(map)
          setEntsReady(true)
        },
        (err) => {
          setEntsReady(true)
          if (!isPermissionDenied(err)) {
            setLoadError(err?.message || 'Could not load entitlements.')
          }
        }
      ),
    []
  )

  const stored = useMemo(() => ents[selected]?.map || normalizeEntitlement(null), [ents, selected])
  const storedBilling = useMemo(() => normalizeBilling(ents[selected]?.raw), [ents, selected])

  // Adopt the stored state when the selection changes. An in-flight edit for
  // the same org is left alone: a snapshot arriving from this very save (or
  // from another operator's tab) must not silently discard what is on screen.
  useEffect(() => {
    setDraft(null)
  }, [selected])

  const working = draft?.map || stored
  const workingBilling = draft?.billing || storedBilling
  const dirty =
    draft !== null && (!sameMap(draft.map, stored) || !sameBilling(draft.billing, storedBilling))

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const list = (orgs || []).filter(
      (o) => !q || o.name.toLowerCase().includes(q) || o.id.toLowerCase().includes(q)
    )
    return list.map((o) => {
      const e = ents[o.id]
      const off = e ? disabledKeys(e.map).length : 0
      const billing = normalizeBilling(e?.raw)
      return { ...o, configured: Boolean(e), off, billing }
    })
  }, [orgs, ents, filter])

  const current = rows.find((o) => o.id === selected) || (orgs || []).find((o) => o.id === selected)

  const edit = (patch) =>
    setDraft({
      map: patch.map || working,
      billing: patch.billing || workingBilling,
    })

  const setKey = (key, on) => edit({ map: { ...working, [key]: on } })
  const setAll = (on) => edit({ map: Object.fromEntries(ALL_MODULE_KEYS.map((k) => [k, on])) })
  const setBilling = (key, value) => edit({ billing: { ...workingBilling, [key]: value } })

  const applyPreset = (presetId) => {
    const preset = COMMERCIAL_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    edit({
      map: applyCommercialPreset(working, presetId),
      billing: { ...workingBilling, plan: preset.plan },
    })
  }

  const save = async () => {
    if (!selected) return
    setBusy(true)
    try {
      await saveEntitlement(
        selected,
        working,
        { uid: user?.uid, email: profile?.email || user?.email || '' },
        workingBilling
      )
      setDraft(null)
      toast.success(`Saved — ${current?.name || selected}`)
    } catch (err) {
      toastCaught(err, 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  const restoreDefault = async () => {
    if (!selected) return
    setBusy(true)
    try {
      await resetEntitlement(selected)
      setDraft(null)
      toast.success('Restored to the full product.')
    } catch (err) {
      toastCaught(err, 'Could not reset.')
    } finally {
      setBusy(false)
    }
  }

  const loading = orgs === null || !entsReady

  return (
    <>
      <PageHeader
        title="Module access"
        subtitle="Which modules each organization can see and use, and the payment recorded against it"
        icon={SlidersHorizontal}
        actions={
          <Badge tone="brand">
            <ShieldCheck size={13} className="mr-1 inline" />
            Platform operator
          </Badge>
        }
      />

      {loadError && (
        <Card className="mb-4 border-l-4 border-l-red-500">
          <p className="text-[13.5px] font-semibold text-red-700">{loadError}</p>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* ── Organizations ─────────────────────────────────────────────── */}
        <Card className="p-0">
          <div className="border-b border-ink-100 p-4">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400"
              />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Find an organization…"
                className="pl-9"
                aria-label="Filter organizations"
              />
            </div>
            <p className="mt-2 text-[11.5px] text-ink-400">
              {loading ? 'Loading…' : `${rows.length} organization${rows.length === 1 ? '' : 's'}`}
            </p>
          </div>

          {loading ? (
            <div className="p-4">
              <SkeletonCard />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={Building2}
                title="No organizations"
                description={
                  filter ? 'Nothing matches that search.' : 'No organization has registered yet.'
                }
              />
            </div>
          ) : (
            <ul className="max-h-[560px] overflow-y-auto p-2">
              {rows.map((o) => {
                const active = o.id === selected
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(o.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        active ? 'is-on' : 'hover:bg-white/45'
                      }`}
                    >
                      <ModuleMark
                        tone={active ? 'brand' : 'slate'}
                        size="sm"
                        className="h-8 w-8 rounded-xl"
                      >
                        <Building2 size={15} />
                      </ModuleMark>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-ink-900">
                          {o.name}
                        </span>
                        <span className="block text-[11.5px] text-ink-400">
                          {o.off === 0
                            ? o.configured
                              ? 'All modules on'
                              : 'All modules on (default)'
                            : `${o.off} of ${TOTAL} off`}
                          {o.billing?.billingStatus
                            ? ` · ${STATUS_LABEL[o.billing.billingStatus] || o.billing.billingStatus}`
                            : ''}
                        </span>
                      </span>
                      {o.off > 0 && <Badge tone="amber">{TOTAL - o.off}</Badge>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {/* ── Modules for the selected org ───────────────────────────────── */}
        {!selected ? (
          <Card className="grid place-items-center py-16">
            <EmptyState
              icon={SlidersHorizontal}
              title="Choose an organization"
              description="Pick one on the left to see which modules it has, and change them."
            />
          </Card>
        ) : (
          <Card className="p-0">
            <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 p-5">
              {/* A minimum width rather than min-w-0. The row wraps, so without
                  a floor the four controls beside it win every pixel and the
                  organization's name — the one thing that says WHOSE modules
                  these are — truncates to two letters. With a floor, the
                  buttons wrap to their own line instead. */}
              <div className="min-w-[13rem] flex-1">
                <p className="truncate text-[15px] font-bold tracking-[-0.015em] text-ink-900">
                  {current?.name || selected}
                </p>
                <p className="text-[11.5px] text-ink-400">
                  {ALL_MODULE_KEYS.filter((k) => working[k] !== false).length} of {TOTAL} modules
                  enabled
                  {ents[selected]?.raw?.updatedByEmail
                    ? ` · last set by ${ents[selected].raw.updatedByEmail}`
                    : ''}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setAll(true)} disabled={busy}>
                Enable all
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAll(false)} disabled={busy}>
                Disable all
              </Button>
              {dirty && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={X}
                  onClick={() => setDraft(null)}
                  disabled={busy}
                >
                  Discard
                </Button>
              )}
              <Button icon={Save} onClick={save} loading={busy} disabled={!dirty}>
                {dirty ? 'Save changes' : 'Saved'}
              </Button>
            </div>

            {dirty && (
              <p className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-[12.5px] font-semibold text-amber-800">
                Unsaved. Nothing changes for this organization until you save.
              </p>
            )}

            <section
              className="border-b border-ink-100 px-5 py-4"
              aria-labelledby="billing-heading"
            >
              <h2 id="billing-heading" className="text-[13.5px] font-bold text-ink-900">
                Post-payment &amp; Plan
              </h2>
              <p className="mt-1 text-[12px] leading-snug text-ink-500">
                Record the plan, payment reference and validity after payment. These fields are
                stored with the module map. They do not switch modules on or off by themselves.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Plan">
                  <Select
                    value={workingBilling.plan}
                    onChange={(e) => setBilling('plan', e.target.value)}
                    disabled={busy}
                  >
                    <option value="">Not recorded</option>
                    {BILLING_PLANS.map((plan) => (
                      <option key={plan} value={plan}>
                        {PLAN_LABEL[plan]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Billing status">
                  <Select
                    value={workingBilling.billingStatus}
                    onChange={(e) => setBilling('billingStatus', e.target.value)}
                    disabled={busy}
                  >
                    <option value="">Not recorded</option>
                    {BILLING_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABEL[status]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Payment reference / UPI UTR">
                  <Input
                    value={workingBilling.paymentRef}
                    onChange={(e) => setBilling('paymentRef', e.target.value.slice(0, 120))}
                    maxLength={120}
                    disabled={busy}
                    autoComplete="off"
                    placeholder="UTR or invoice number"
                  />
                </Field>
                <Field label="Valid until">
                  <Input
                    type="date"
                    value={workingBilling.validUntil}
                    onChange={(e) => setBilling('validUntil', e.target.value)}
                    disabled={busy}
                  />
                </Field>
                <Field label="Billing notes" className="sm:col-span-2">
                  <Textarea
                    value={workingBilling.billingNotes}
                    onChange={(e) => setBilling('billingNotes', e.target.value.slice(0, 500))}
                    maxLength={500}
                    rows={3}
                    disabled={busy}
                    placeholder="Invoice notes, bank reference, or anything the next operator needs"
                  />
                </Field>
              </div>
            </section>

            <section
              className="border-b border-ink-100 px-5 py-4"
              aria-labelledby="presets-heading"
            >
              <h2 id="presets-heading" className="text-[13.5px] font-bold text-ink-900">
                Commercial product presets
              </h2>
              <p className="mt-1 text-[12px] leading-snug text-ink-500">
                One click sets the matching suite modules. An individual product turns the others
                off. Full OHS Suite turns every standard module on. You can still change any switch
                below before saving.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {COMMERCIAL_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="soft"
                    size="sm"
                    disabled={busy}
                    onClick={() => applyPreset(preset.id)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </section>

            <ul className="divide-y divide-ink-100">
              {MODULES.map((m) => (
                <ModuleRow
                  key={m.key}
                  module={m}
                  on={working[m.key] !== false}
                  changed={
                    draft !== null && (stored[m.key] !== false) !== (working[m.key] !== false)
                  }
                  disabled={busy}
                  onChange={(on) => setKey(m.key, on)}
                />
              ))}
            </ul>

            {/* Licensed the same way, listed apart, because the default is the
                opposite: a module is on unless switched off, an add-on is off
                unless switched on. Mixing them into one list would put two
                different meanings under one set of switches. */}
            {ADDONS.length > 0 && (
              <>
                <p className="border-y border-ink-100 bg-surface-50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wide text-ink-400">
                  Add-ons · off unless switched on
                </p>
                <ul className="divide-y divide-ink-100">
                  {ADDONS.map((a) => (
                    <ModuleRow
                      key={a.key}
                      module={a}
                      on={working[a.key] === true}
                      changed={
                        draft !== null && (stored[a.key] === true) !== (working[a.key] === true)
                      }
                      disabled={busy}
                      onChange={(on) => setKey(a.key, on)}
                    />
                  ))}
                </ul>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 p-5">
              <p className="max-w-md text-[11.5px] text-ink-400">
                An organization with no record here gets the full product — every module on, every
                add-on off. Restoring the default deletes its record rather than writing each
                switch, so modules added later stay on and add-ons added later stay off.
              </p>
              <Button
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                onClick={restoreDefault}
                disabled={busy || !ents[selected]}
              >
                Restore default
              </Button>
            </div>
          </Card>
        )}
      </div>
    </>
  )
}

/** One module, its description, and the switch that governs it. */
function ModuleRow({ module: m, on, changed, disabled, onChange }) {
  const Icon = m.icon
  return (
    <li className={`flex items-start gap-4 px-5 py-4 ${changed ? 'bg-amber-50/60' : ''}`}>
      <span
        className={`mt-0.5 grid h-9 w-9 flex-none place-items-center rounded-xl ${on ? 'bg-brand-50 text-brand-700' : 'bg-surface-100 text-ink-400'}`}
      >
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-[13.5px] font-bold ${on ? 'text-ink-900' : 'text-ink-400'}`}>
          {m.title}
          {changed && (
            <span className="ml-2 text-[11px] font-semibold text-amber-700">changed</span>
          )}
        </p>
        <p className="mt-0.5 text-[12px] leading-snug text-ink-500">{m.description}</p>
      </div>
      <Switch checked={on} disabled={disabled} onChange={onChange} label={m.title} />
    </li>
  )
}

/**
 * A switch, not a checkbox — the state it carries is "on for this customer",
 * which is a setting rather than a selection. Still a real `button` with
 * `role="switch"`, so a screen reader announces it as one and the keyboard
 * reaches it without help.
 */
function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative mt-1 h-6 w-11 flex-none rounded-full transition-colors duration-200 ease-emil disabled:opacity-50 ${
        checked ? 'bg-brand-600' : 'bg-ink-200'
      }`}
    >
      <span
        className={`absolute top-0.5 grid h-5 w-5 place-items-center rounded-full bg-white shadow-elev-sm transition-transform duration-200 ease-emil ${
          checked ? 'translate-x-[22px]' : 'translate-x-0.5'
        }`}
      >
        {checked && <Check size={12} className="text-brand-700" />}
      </span>
    </button>
  )
}
