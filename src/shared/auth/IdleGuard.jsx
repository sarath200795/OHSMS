// ─────────────────────────────────────────────────────────────────────────────
// The inactivity logout, as one component AppChrome mounts.
//
// It was inline in AppChrome, and that is how a shell that did not go through
// AppChrome came to be the only screen in the product without it. Every tenant
// route goes through AppChrome; extracting the timeout keeps a later shell from
// forgetting it the way that earlier one did.
//
// Extracted rather than copied. A second inline copy would be a second thing to
// remember when the timeout changes, and this file exists because the first
// copy was already the thing nobody remembered.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react'
import { useIdleTimeout } from './useIdleTimeout'

/**
 * Signs `signOut` out on expiry and offers a countdown before it happens.
 *
 * Renders nothing until the warning phase, so it costs a shell one line and no
 * layout.
 */
export default function IdleGuard({ signOut }) {
  const { isWarning, isExpired, remainingSeconds, resetActivity } = useIdleTimeout()

  useEffect(() => {
    if (isExpired && signOut) signOut()
  }, [isExpired, signOut])

  if (!isWarning) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm animate-fade-in"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="idle-title"
    >
      <div className="card w-full max-w-sm p-6 shadow-elev-lg">
        <h2 id="idle-title" className="mb-2 text-lg font-bold text-ink-900">
          Session expiring soon
        </h2>
        <p className="mb-6 text-[14px] text-ink-600">
          You have been inactive for a while. You will be signed out in{' '}
          <span className="font-bold text-red-600">{remainingSeconds}</span> seconds to protect your
          account.
        </p>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => signOut?.()}
            className="rounded-xl px-4 py-2 text-[13px] font-bold text-ink-600 transition-colors hover:bg-surface-100"
          >
            Sign out
          </button>
          <button
            type="button"
            onClick={resetActivity}
            className="rounded-xl bg-brand-600 px-4 py-2 text-[13px] font-bold text-white shadow-brand-sm transition-colors hover:bg-brand-500"
          >
            Stay signed in
          </button>
        </div>
      </div>
    </div>
  )
}
