import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { can } from './permissions'
import SamLoading from '../layout/SamLoading'
import { Button } from '../ui'
import ForcePasswordChange from '../../pages/auth/ForcePasswordChange'

/**
 * Guards the authenticated app. Redirects:
 *   - not signed in            → /login
 *   - signed in, no profile    → a terminal no-workspace screen with sign-out
 *   - signed in, pending       → /pending
 *   - requireAdmin & not admin → /dashboard
 *   - requireCap & lacking it  → /dashboard
 */
export default function ProtectedRoute({ children, requireAdmin = false, requireCap = null }) {
  const { loading, profileReady, isAuthed, profile, isApproved, isAdmin, role, signOut } = useAuth()
  const location = useLocation()

  if (loading) return <SamLoading label="Getting your workspace ready…" />
  if (!isAuthed) return <Navigate to="/login" state={{ from: location }} replace />
  // Authenticated but the profile is still resolving — wait, don't bounce to
  // /login (bouncing races the login redirect and causes a loop).
  if (!profileReady) return <SamLoading label="Loading your profile…" />
  // The fetch finished and there is still no tenant profile. A platform
  // operator belongs to no organization on purpose, and a half-created account
  // looks the same from here. Waiting longer cannot produce a workspace, so
  // this has to be a way out rather than a spinner that never ends.
  if (!profile) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-4">
        <div className="card flex max-w-md flex-col items-center gap-4 p-10 text-center">
          <div>
            <h1 className="text-2xl font-bold text-ink-900">No workspace for this account</h1>
            <p className="mt-1 text-sm text-ink-500">
              This sign-in is not a member of an organization on this suite. Sign out and use a
              customer account, or open the operator console if that is the account you meant.
            </p>
          </div>
          <Button onClick={() => signOut?.()}>Sign out</Button>
        </div>
      </div>
    )
  }
  // Provisioned employees must replace the temporary password before anything else.
  if (profile.mustChangePassword) return <ForcePasswordChange />
  if (!isApproved) return <Navigate to="/pending" replace />
  // Turned away from an admin-only screen — send them to their own home rather
  // than to /hub, which is no longer where anyone lands and which a plain
  // member has no particular reason to be looking at.
  if (requireAdmin && !isAdmin) return <Navigate to="/portal" replace />
  if (requireCap && !can(role, requireCap)) return <Navigate to="/portal" replace />

  return children
}
