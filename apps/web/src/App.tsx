import { useEffect, useState, type FormEvent } from 'react'

import './App.css'
import {
  login,
  logout,
  refreshSession,
  register,
  type AuthSession,
} from './lib/api'
import { MastersPage } from './features/masters/MastersPage'
import { StockPage } from './features/inventory/StockPage'
import { ProductionPage } from './features/production/ProductionPage'
import { SalesPage } from './features/sales/SalesPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { AccountPage } from './features/account/AccountPage'
import { WagesPage } from './features/wages/WagesPage'
import { DashboardPage } from './features/dashboard/DashboardPage'

function App() {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    refreshSession()
      .then(setSession)
      .catch(() => setSession(null))
      .finally(() => setCheckingSession(false))
  }, [])

  if (checkingSession) {
    return (
      <div className="session-loader">
        <span className="brand-mark" aria-hidden="true">GB</span>
        <p>Loading your business…</p>
      </div>
    )
  }

  if (!session) {
    return <AuthScreen onAuthenticated={setSession} />
  }

  return (
    <Dashboard
      session={session}
      onLogout={async () => {
        await logout().catch(() => undefined)
        setSession(null)
      }}
    />
  )
}

function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (session: AuthSession) => void
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    const form = new FormData(event.currentTarget)

    try {
      const result =
        mode === 'login'
          ? await login({
              businessSlug: String(form.get('businessSlug')),
              phone: String(form.get('phone')),
              password: String(form.get('password')),
            })
          : await register({
              businessName: String(form.get('businessName')),
              ownerName: String(form.get('ownerName')),
              phone: String(form.get('phone')),
              email: String(form.get('email') ?? ''),
              password: String(form.get('password')),
            })

      onAuthenticated(result)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to continue. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-intro">
        <div className="brand auth-brand">
          <span className="brand-mark" aria-hidden="true">GB</span>
          <div>
            <strong>Glass Ledger</strong>
            <span>Bangle stock management</span>
          </div>
        </div>
        <div>
          <span className="eyebrow">Built for Firozabad workflows</span>
          <h1>Har toda, har ganda aur har worker ka clear record.</h1>
          <p>
            Plain aur decorated bangles ka stock auditable ledger ke saath
            manage karein—design, size aur production stage ke hisaab se.
          </p>
        </div>
        <div className="auth-points">
          <span>Tenant-isolated business data</span>
          <span>Worker pending stock tracking</span>
          <span>Permanent transaction history</span>
        </div>
      </section>

      <section className="auth-form-wrap">
        <form className="auth-form" onSubmit={handleSubmit}>
          <div>
            <span className="eyebrow">
              {mode === 'login' ? 'Welcome back' : 'Start your trial'}
            </span>
            <h2>
              {mode === 'login'
                ? 'Sign in to your business'
                : 'Create a business account'}
            </h2>
          </div>

          {mode === 'register' && (
            <>
              <label>
                Business name
                <input
                  name="businessName"
                  placeholder="e.g. Star Bangles"
                  minLength={2}
                  required
                />
              </label>
              <label>
                Owner name
                <input name="ownerName" placeholder="Your full name" minLength={2} required />
              </label>
            </>
          )}

          {mode === 'login' && (
            <label>
              Business code
              <input
                name="businessSlug"
                placeholder="e.g. star-bangles-a1b2c3"
                autoCapitalize="none"
                required
              />
            </label>
          )}

          <label>
            Phone number
            <input
              name="phone"
              type="tel"
              inputMode="tel"
              placeholder="9876543210"
              pattern="\+?[0-9]{6,15}"
              required
            />
          </label>

          {mode === 'register' && (
            <label>
              Email <small>Optional</small>
              <input name="email" type="email" placeholder="owner@example.com" />
            </label>
          )}

          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={8}
              maxLength={72}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>

          {error && <div className="form-error" role="alert">{error}</div>}

          <button type="submit" disabled={submitting}>
            {submitting
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>

          <button
            className="auth-switch"
            type="button"
            onClick={() => {
              setError('')
              setMode((current) => (current === 'login' ? 'register' : 'login'))
            }}
          >
            {mode === 'login'
              ? 'New business? Create an account'
              : 'Already registered? Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}

type AppPage =
  | 'dashboard'
  | 'masters'
  | 'stock'
  | 'production'
  | 'wages'
  | 'sales'
  | 'reports'
  | 'account'

const navItems: Array<{ id: AppPage; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'stock', label: 'Stock' },
  { id: 'production', label: 'Production' },
  { id: 'wages', label: 'Workers / Khata' },
  { id: 'sales', label: 'Sales' },
  { id: 'masters', label: 'Masters' },
  { id: 'reports', label: 'Reports' },
  { id: 'account', label: 'Business & users' },
]

function Dashboard({
  session,
  onLogout,
}: {
  session: AuthSession
  onLogout: () => Promise<void>
}) {
  const [page, setPage] = useState<AppPage>('dashboard')

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">GB</span>
          <div>
            <strong>Glass Ledger</strong>
            <span>Bangle stock</span>
          </div>
        </div>

        <nav aria-label="Primary navigation">
          {navItems.map((item) => (
            <a
              key={item.id}
              className={page === item.id ? 'active' : ''}
              href={`#${item.id}`}
              onClick={(event) => {
                event.preventDefault()
                setPage(item.id)
              }}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="tenant">
          <div className="tenant-info">
            <span>Current business</span>
            <strong>{session.user.tenant.name}</strong>
          </div>
          <button className="sidebar-logout" type="button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <main>
        {page === 'dashboard' && (
          <DashboardPage session={session} onNavigate={setPage} />
        )}
        {page === 'masters' && <MastersPage />}
        {page === 'stock' && <StockPage />}
        {page === 'production' && <ProductionPage />}
        {page === 'wages' && <WagesPage />}
        {page === 'sales' && <SalesPage />}
        {page === 'reports' && <ReportsPage />}
        {page === 'account' && (
          <AccountPage currentUserRoles={session.user.roles} />
        )}
      </main>
    </div>
  )
}

export default App
