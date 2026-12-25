# Platform console — module access

Which modules each organization can see and use, controlled from the operator
console at `https://weehs.org/platform/` by whoever operates the platform.
Nobody else can reach it, and no tenant can grant itself a module.

This suite (`suite.weehs.org`) no longer serves `/platform` or
`/platform/login`. Visiting those paths here falls through to the app's normal
not-found handling. The grant, the entitlement documents, the Firestore rules
and the `listPlatformOrganizations` callable still live in this repository,
because the console at `https://weehs.org/platform/` writes and reads them.

## How the control works

Three layers, and only the last one is a real control:

| Layer           | What it does                                                                      | Where                                                                            |
| --------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| The tile grids  | A disabled module is not offered                                                  | `pages/portal/Home.jsx`, `pages/Dashboard.jsx`                                   |
| The route       | A bookmark to a disabled module gets a "not enabled" screen instead of the module | `shared/modules/ModuleGate.jsx`, mounted by `Protected moduleKey=…` in `App.jsx` |
| Firestore rules | Only a platform operator may write an entitlement                                 | `firestore.rules` → `match /moduleEntitlements/{orgId}`                          |

The first two are presentation and can be defeated in a browser. The third
cannot, which is why the entitlement lives in a top-level collection rather than
as a field on `organizations/{orgId}` — that document is writable by the org's
own admin (`allow update: if isAdminOf(orgId)`), so an entitlement stored there
would be one the tenant could switch back on.

## A separate application

The console is not a screen inside the customer app. It lives at
`https://weehs.org/platform/`, with its own sign-in, and the customer app
contains no link to it.

That separation is not decoration. Deciding what _other_ organizations may use
while signed in as an admin of one of them, under a header carrying that
customer's name, is how the wrong organization gets edited. So:

- The operator account **belongs to no organization**. It has no `/users`
  profile, no role and no `orgId`.
- Customer `/login` on this suite is not an operator entrance. An operator
  account that signs in here has no tenant profile, so it never enters the
  customer app.
- There is no SSO, no password reset and no sign-up on the operator page. Each
  would be another way in to the highest-privilege screen in the system.

**One browser, one identity.** Firebase Auth keeps a single session per browser
profile, so signing in as the operator signs you out of the tenant app in that
browser, and vice versa. You cannot be a customer and the operator at the same
time — which is the point. To have both open, use a second browser profile or a
private window.

## Who counts as the operator

The existence of `platformAdmins/{uid}`. Nothing else — not a role, not a custom
claim, not an email allowlist.

**No client operation can write that collection.** That is the design, not a gap:
an org admin edits `/users` for their own tenant every day, so any grant derived
from a document they control would be a grant they control. The only ways in are
the Firebase console and the Admin SDK, both of which already require
project-level access — the same authority the collection stands in for.

The rules also refuse `list`, so "am I an operator?" cannot be turned into a
roster of the platform's operators by anyone with an account.

## Granting it

**Production** — Firebase console:

1. Authentication → Users → **Add user**. Create a dedicated operator account
   (e.g. `operator@yourcompany.com`). Do **not** reuse an account that belongs to
   a customer organization, and do not give this one an organization.
2. Copy its UID.
3. Firestore → Start collection `platformAdmins` → Document ID = that UID.
4. Add one field, `note` (string), e.g. `platform owner`. The field is only there so the next person to read the console knows whose UID it is; existence is the grant.

Then go to `https://weehs.org/platform/` and sign in with that account.

**Local development** — the emulator write is scripted:

```bash
npm run platform:grant -- <uid>
```

Run the same command with `--prod` and it prints the console steps above rather
than writing anything.

## Revoking

Delete the document. Open tabs lose the console within seconds — the client
watches the document rather than reading it once — and every write from that
account is refused from the same moment.

## The default: absent means enabled

An organization with **no** record in `moduleEntitlements` gets the full product.
That is deliberate, in two places:

- **No document** → every org was in exactly this state before entitlements
  existed, so shipping this took nothing away from anyone.
- **Document present, key missing** → a module added to the registry later is
  **on**. Otherwise every new module would be invisible to every existing tenant
  until someone re-saved each one, and a shipped feature nobody can see is the
  worse failure.

Only an explicit `false` disables a module. `normalizeEntitlement` in
`shared/modules/entitlements.js` is what makes that true at every call site.

"Restore default" on the console **deletes** the record rather than writing every
module `true`, so the org keeps getting new modules automatically.

## Post-payment fields

The same `moduleEntitlements/{orgId}` document may also carry a billing ledger.
Every key is optional. A document written before these fields existed is still
valid, and a save that omits them is still accepted.

| Field           | Meaning                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `plan`          | `individual`, `suite`, `trial`, `custom`, or empty                     |
| `billingStatus` | `active`, `pending_payment`, `trial`, `suspended`, `expired`, or empty |
| `paymentRef`    | UPI UTR or invoice number, at most 120 characters                      |
| `validUntil`    | `YYYY-MM-DD`, or empty                                                 |
| `billingNotes`  | Free text, at most 500 characters                                      |

Only a platform operator may write them. The rules refuse any other key, any
value outside those lists, and any over-long string.

These fields are a record of payment. They do **not** switch modules. Access is
still the `modules` map: an organization whose `billingStatus` is `expired`
keeps whatever modules the operator last saved until those switches change.
The console's commercial presets (Fire Marshal, HECP LOTO, Permit to Work,
ISO 45001 Auditor, HIRA, Full OHS Suite) fill that map in one click; the
per-module switches remain underneath.

Approved members of the organization can read the entitlement document, which
is how the app knows which tiles to draw. The billing fields travel with that
read. Do not put anything in `billingNotes` that a tenant admin must not see.

A replica of this console — including one hosted on another origin — must write
this same shape. Deploy `firestore.rules` before a client that writes the new
keys, or those saves are refused.

## Organizations

The organizations screen on `https://weehs.org/platform/` lists every
organization: its name, the activity already stored for it, and every admin's
name and email.

Activity is not a new field. Nothing on the organization document says
active or suspended. The page reports what is already there:

- membership, from `/users` `status` — `approved`, and a profile written
  before that field existed, counts as active; the organization is
  suspended only when every profile in it is `suspended`
- `createdAt` on the organization
- the newest `auditLogs` `at`, which is the last activity
- counts of users (by that status), sites (the centre registry), and audit
  events in the last 30 days
- those events grouped by type: the `module` written on the entry
  (incidents, inspections, permits, LOTO, and whatever else a module
  records). User-administration actions are their own type even when the
  module field is `core`. The newest ten in the window come back with a
  short description, the actor's name and the time. A row shows the top
  types; opening it shows the full breakdown. The page can be filtered to
  organizations that recorded a chosen type in that window.

A count that could not be read is shown as unavailable. Zero would mean the
customer has none, and a failed read is not that.

The browser does not query those collections. The operator belongs to no
organization, and `/users` is readable only by an approved member of the same
org, so a client list cannot see another tenant's admins. Letting
`isPlatformAdmin()` list `/users` would also hand over every other field on
the profile. `listPlatformOrganizations` is a callable: it checks
`platformAdmins/{uid}` with the Admin SDK and returns only the fields above.
The request carries no organization id.

The email is the one stored on the profile. When that field is missing or
blank, the callable reads the email on the Auth account — the address the
person signs in with — and uses that. A profile that already has an email
keeps it. An account with no email in either place stays blank.

The page can be filtered by organization name, by admin email, and by
activity type. Each one that is filled in applies.

## What this is not

Entitlements are a **packaging** control, not a confidentiality boundary. A
tenant whose Permit-to-Work is switched off still has Firestore read access to
its own `organizations/{orgId}/permits` collection — the generic org rules are
unchanged — so its own data has not been sealed away from it, only removed from
its product. If a module ever needs to be genuinely unreachable rather than
merely un-offered, the per-collection rules are where that goes, and it needs
its own design: the mapping from module to collection is not one-to-one
(`equipment` covers extinguishers, AEDs, fire alarms and signage; `actions` and
`weather` have no collection of their own).

## Adding a module to the system

Nothing to do. Add it to `shared/modules/registry.js` as usual and mount its
route with `moduleKey="<its key>"`. It appears on the console for every
organization, on by default, and its route is gated automatically.
