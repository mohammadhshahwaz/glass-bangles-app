import { useEffect, useState, type FormEvent } from 'react'

import {
  createAccountUser,
  getAccount,
  getAccountUsers,
  getAuditLogs,
  updateAccountUser,
  updateBusiness,
  updateSubscription,
  type AccountData,
  type AccountRole,
  type AccountUser,
  type AuditEntry,
  type SubscriptionPlan,
} from '../../lib/api'
import './AccountPage.css'

type AccountTab = 'business' | 'team' | 'subscription' | 'audit'

export function AccountPage({
  currentUserRoles,
}: {
  currentUserRoles: string[]
}) {
  const [tab, setTab] = useState<AccountTab>('business')
  const [account, setAccount] = useState<AccountData | null>(null)
  const [users, setUsers] = useState<AccountUser[]>([])
  const [roles, setRoles] = useState<AccountRole[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const isOwner = currentUserRoles.includes('Owner')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const accountResult = await getAccount()
      setAccount(accountResult)
      const userResult = await getAccountUsers().catch(() => null)
      if (userResult) {
        setUsers(userResult.users)
        setRoles(userResult.roles)
      }
      if (isOwner) {
        const auditResult = await getAuditLogs()
        setAudit(auditResult.logs)
      }
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function saveBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      await updateBusiness({
        name: String(form.get('name')),
        piecesPerGanda: Number(form.get('piecesPerGanda')),
        gandaPerToda: Number(form.get('gandaPerToda')),
        factoryGandaPerToda: Number(form.get('factoryGandaPerToda')),
      })
      setNotice('Business settings saved.')
      await load()
    } catch (requestError) {
      setError(messageOf(requestError))
    }
  }

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await createAccountUser({
        name: String(form.get('name')),
        phone: String(form.get('phone')),
        email: String(form.get('email') ?? ''),
        password: String(form.get('password')),
        roleId: String(form.get('roleId')),
      })
      formElement.reset()
      setNotice('Team user created. Share the login details securely.')
      await load()
    } catch (requestError) {
      setError(messageOf(requestError))
    }
  }

  async function toggleUser(user: AccountUser) {
    try {
      await updateAccountUser(user.id, {
        status: user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
      })
      setNotice(
        user.status === 'ACTIVE' ? 'User access disabled.' : 'User access restored.',
      )
      await load()
    } catch (requestError) {
      setError(messageOf(requestError))
    }
  }

  async function selectPlan(plan: SubscriptionPlan) {
    try {
      await updateSubscription(plan)
      setNotice('Plan preference updated. Online payment activation is not enabled yet.')
      await load()
    } catch (requestError) {
      setError(messageOf(requestError))
    }
  }

  if (loading && !account) {
    return <div className="account-loading">Loading account…</div>
  }

  return (
    <div className="account-page">
      <header className="account-header">
        <div>
          <span className="eyebrow">SaaS account</span>
          <h1>Business & subscription</h1>
          <p>Users, plan, security trail aur tenant settings ek jagah.</p>
        </div>
        {account?.tenant.subscription && (
          <span className="account-plan-badge">
            {account.tenant.subscription.plan} ·{' '}
            {account.tenant.subscription.status}
          </span>
        )}
      </header>

      {(error || notice) && (
        <div className={error ? 'form-error account-message' : 'account-notice'}>
          {error || notice}
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => {
              setError('')
              setNotice('')
            }}
          >
            ×
          </button>
        </div>
      )}

      <div className="account-layout">
        <nav className="account-tabs">
          {[
            ['business', 'Business'],
            ['team', 'Team users'],
            ['subscription', 'Subscription'],
            ['audit', 'Audit trail'],
          ].map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? 'active' : ''}
              type="button"
              onClick={() => setTab(id as AccountTab)}
            >
              {label}
            </button>
          ))}
        </nav>

        <section className="account-content">
          {tab === 'business' && account && (
            <>
              <SectionTitle
                title="Business profile"
                detail={`Business code: ${account.tenant.slug}`}
              />
              <form className="account-form" onSubmit={saveBusiness}>
                <label>
                  Business name
                  <input
                    name="name"
                    defaultValue={account.tenant.name}
                    minLength={2}
                    required
                    disabled={!isOwner}
                  />
                </label>
                <label>
                  Pieces in one ganda
                  <input
                    name="piecesPerGanda"
                    type="number"
                    min={1}
                    max={100}
                    defaultValue={account.tenant.piecesPerGanda}
                    required
                    disabled={!isOwner}
                  />
                </label>
                <label>
                  Ganda in one toda (stock / finished)
                  <input
                    name="gandaPerToda"
                    type="number"
                    min={1}
                    max={1000}
                    defaultValue={account.tenant.gandaPerToda}
                    required
                    disabled={!isOwner}
                  />
                  <small>
                    Finished stock aur sale mein toda isi hisaab se (jaise 72).
                  </small>
                </label>
                <label>
                  Ganda in one factory toda
                  <input
                    name="factoryGandaPerToda"
                    type="number"
                    min={1}
                    max={1000}
                    defaultValue={account.tenant.factoryGandaPerToda ?? 78}
                    required
                    disabled={!isOwner}
                  />
                  <small>
                    Factory issue packing (jaise 78). Farq normal process
                    allowance hai.
                  </small>
                </label>
                {isOwner ? (
                  <button type="submit">Save settings</button>
                ) : (
                  <p className="account-help">Only the Owner can edit these settings.</p>
                )}
              </form>
            </>
          )}

          {tab === 'team' && account && (
            <>
              <SectionTitle
                title="Team users"
                detail={`${users.length} of ${
                  account.plans[account.tenant.subscription?.plan ?? 'BASIC'].maxUsers
                } plan users`}
              />
              {isOwner && (
                <form className="team-form" onSubmit={addUser}>
                  <input name="name" placeholder="Full name" minLength={2} required />
                  <input
                    name="phone"
                    placeholder="Phone"
                    pattern="\+?[0-9]{6,15}"
                    required
                  />
                  <input name="email" type="email" placeholder="Email (optional)" />
                  <input
                    name="password"
                    type="password"
                    placeholder="Temporary password"
                    minLength={8}
                    maxLength={72}
                    required
                  />
                  <select name="roleId" required defaultValue="">
                    <option value="" disabled>Select role</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>{role.name}</option>
                    ))}
                  </select>
                  <button type="submit">Add user</button>
                </form>
              )}
              <div className="account-list">
                {users.map((user) => (
                  <article key={user.id} className="account-user">
                    <div>
                      <strong>{user.name}</strong>
                      <p>
                        {user.phone} · {user.roles.map(({ role }) => role.name).join(', ')}
                      </p>
                    </div>
                    <div>
                      <span className={`user-status ${user.status.toLowerCase()}`}>
                        {user.status}
                      </span>
                      {isOwner && !user.roles.some(({ role }) => role.name === 'Owner') && (
                        <button type="button" onClick={() => void toggleUser(user)}>
                          {user.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {!users.length && <p className="account-help">User list is not available.</p>}
              </div>
            </>
          )}

          {tab === 'subscription' && account && (
            <>
              <SectionTitle
                title="Subscription plans"
                detail={
                  account.tenant.subscription?.status === 'TRIALING'
                    ? `Trial ends ${formatDate(account.tenant.subscription.trialEndsAt)}`
                    : 'Subscription account'
                }
              />
              <div className="plan-grid">
                {(Object.entries(account.plans) as Array<
                  [SubscriptionPlan, AccountData['plans'][SubscriptionPlan]]
                >).map(([id, plan]) => {
                  const selected = account.tenant.subscription?.plan === id
                  return (
                    <article key={id} className={selected ? 'plan-card selected' : 'plan-card'}>
                      <span>{id}</span>
                      <h2>₹{plan.monthlyPrice}<small>/month</small></h2>
                      <p>Up to {plan.maxUsers} users</p>
                      <button
                        type="button"
                        disabled={!isOwner || selected}
                        onClick={() => void selectPlan(id)}
                      >
                        {selected ? 'Current plan' : 'Choose plan'}
                      </button>
                    </article>
                  )
                })}
              </div>
              <p className="account-help">
                Plan selection is ready. Automatic UPI/payment activation requires a
                payment gateway before customer launch.
              </p>
            </>
          )}

          {tab === 'audit' && (
            <>
              <SectionTitle
                title="Audit trail"
                detail="Latest 100 account-level security changes"
              />
              {!isOwner ? (
                <p className="account-help">Only the Owner can view audit history.</p>
              ) : (
                <div className="audit-list">
                  {audit.map((entry) => (
                    <article key={entry.id}>
                      <strong>{entry.action.replaceAll('_', ' ')}</strong>
                      <p>
                        {entry.user?.name ?? 'System'} · {entry.entityType} ·{' '}
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </article>
                  ))}
                  {!audit.length && (
                    <p className="account-help">No account changes recorded yet.</p>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function SectionTitle({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="account-section-title">
      <div>
        <span className="eyebrow">Account controls</span>
        <h2>{title}</h2>
      </div>
      <span>{detail}</span>
    </div>
  )
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(
    new Date(value),
  )
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Unable to complete the request.'
}
