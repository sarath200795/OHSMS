// @vitest-environment jsdom
//
// A signed-in account with no tenant profile used to be sent to /platform.
// That door is gone, so this guard has to end the wait itself: a spinner that
// never resolves is what an operator, or a half-created account, would
// otherwise sit on after signing in here.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const auth = {
  loading: false,
  profileReady: true,
  isAuthed: true,
  profile: null,
  isApproved: false,
  isAdmin: false,
  role: null,
  signOut: vi.fn(),
}

vi.mock('./AuthContext', () => ({ useAuth: () => auth }))
vi.mock('react-router-dom', () => ({
  Navigate: ({ to }) => <div>redirect:{to}</div>,
  useLocation: () => ({ pathname: '/portal' }),
}))
vi.mock('../layout/SamLoading', () => ({
  default: ({ label }) => <div>{label}</div>,
}))
vi.mock('../../pages/auth/ForcePasswordChange', () => ({
  default: () => <div>force-password</div>,
}))

const { default: ProtectedRoute } = await import('./ProtectedRoute')

beforeEach(() => {
  auth.signOut.mockReset()
  Object.assign(auth, {
    loading: false,
    profileReady: true,
    isAuthed: true,
    profile: null,
    isApproved: false,
    isAdmin: false,
    role: null,
  })
})

describe('a signed-in account whose profile has not arrived yet', () => {
  it('keeps waiting rather than declaring the account has no workspace', () => {
    auth.profileReady = false
    render(
      <ProtectedRoute>
        <div>workspace</div>
      </ProtectedRoute>
    )
    expect(screen.getByText('Loading your profile…')).toBeTruthy()
    expect(screen.queryByText(/no workspace/i)).toBeNull()
  })
})

describe('a signed-in account with no tenant profile', () => {
  it('stops waiting and offers a way out', () => {
    render(
      <ProtectedRoute>
        <div>workspace</div>
      </ProtectedRoute>
    )
    expect(screen.getByRole('heading', { name: /no workspace for this account/i })).toBeTruthy()
    expect(screen.queryByText('workspace')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(auth.signOut).toHaveBeenCalled()
  })
})

describe('a signed-in member', () => {
  it('renders the protected screen', () => {
    auth.profile = { status: 'approved', role: 'admin' }
    auth.isApproved = true
    auth.isAdmin = true
    auth.role = 'admin'
    render(
      <ProtectedRoute>
        <div>workspace</div>
      </ProtectedRoute>
    )
    expect(screen.getByText('workspace')).toBeTruthy()
  })
})
