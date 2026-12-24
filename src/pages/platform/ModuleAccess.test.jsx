// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const org = vi.hoisted(() => ({
  listOrganizations: vi.fn(),
}))
const ents = vi.hoisted(() => ({
  subscribeAllEntitlements: vi.fn(),
  saveEntitlement: vi.fn(),
  resetEntitlement: vi.fn(),
}))

vi.mock('../../shared/org/orgData', () => org)
vi.mock('../../shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'ops', email: 'ops@t.co' }, profile: null }),
}))
vi.mock('../../shared/modules/entitlements', async () => {
  const actual = await vi.importActual('../../shared/modules/entitlements')
  return {
    ...actual,
    subscribeAllEntitlements: ents.subscribeAllEntitlements,
    saveEntitlement: ents.saveEntitlement,
    resetEntitlement: ents.resetEntitlement,
  }
})

const { default: ModuleAccess } = await import('./ModuleAccess.jsx')

beforeEach(() => {
  org.listOrganizations.mockResolvedValue([{ id: 'orgA', name: 'Acme Works' }])
  ents.subscribeAllEntitlements.mockImplementation((cb) => {
    cb({})
    return () => {}
  })
  ents.saveEntitlement.mockResolvedValue({})
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ModuleAccess post-payment form', () => {
  it('shows billing fields and commercial presets after an organization is chosen', async () => {
    render(<ModuleAccess />)
    fireEvent.click(await screen.findByRole('button', { name: /Acme Works/ }))
    expect(screen.getByRole('heading', { name: 'Post-payment & Plan' })).toBeTruthy()
    expect(screen.getByLabelText('Plan')).toBeTruthy()
    expect(screen.getByLabelText('Billing status')).toBeTruthy()
    expect(screen.getByLabelText('Payment reference / UPI UTR')).toBeTruthy()
    expect(screen.getByLabelText('Valid until')).toBeTruthy()
    expect(screen.getByLabelText('Billing notes')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fire Marshal' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Full OHS Suite' })).toBeTruthy()
  })

  it('saves billing fields with the module map', async () => {
    render(<ModuleAccess />)
    fireEvent.click(await screen.findByRole('button', { name: /Acme Works/ }))
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: 'suite' } })
    fireEvent.change(screen.getByLabelText('Billing status'), { target: { value: 'active' } })
    fireEvent.change(screen.getByLabelText('Payment reference / UPI UTR'), {
      target: { value: 'UTR-42' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(ents.saveEntitlement).toHaveBeenCalled())
    const [, , , billing] = ents.saveEntitlement.mock.calls[0]
    expect(billing).toMatchObject({
      plan: 'suite',
      billingStatus: 'active',
      paymentRef: 'UTR-42',
    })
  })
})
