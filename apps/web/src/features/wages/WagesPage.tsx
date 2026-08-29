import { useEffect, useMemo, useState, type FormEvent } from 'react'

import {
  createWagePayout,
  createWageRate,
  deactivateWageRate,
  getMasters,
  getWageOverview,
  getWorkerKhata,
  reverseWagePayout,
  type MasterData,
  type WageLedgerEntry,
  type WageRate,
  type WageWorkerRow,
  type WorkerKhata,
} from '../../lib/api'
import { formatRupee } from '../../lib/format'
import '../inventory/StockPage.css'
import './WagesPage.css'

type Tab = 'ledger' | 'rates' | 'pay'

const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'ledger', label: 'Khata' },
  { id: 'rates', label: 'Rates' },
  { id: 'pay', label: 'Pay / peshgi' },
]

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

export function WagesPage() {
  const [masters, setMasters] = useState<MasterData | null>(null)
  const [workers, setWorkers] = useState<WageWorkerRow[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [khata, setKhata] = useState<WorkerKhata | null>(null)
  const [tab, setTab] = useState<Tab>('ledger')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadOverview(preferredId?: string | null) {
    const [mastersData, overview] = await Promise.all([
      getMasters(),
      getWageOverview(),
    ])
    setMasters(mastersData)
    setWorkers(overview.workers)
    const nextId =
      preferredId && overview.workers.some((worker) => worker.id === preferredId)
        ? preferredId
        : overview.workers[0]?.id ?? null
    setSelectedId(nextId)
    if (nextId) {
      setKhata(await getWorkerKhata(nextId))
    } else {
      setKhata(null)
    }
  }

  async function refresh(workerId = selectedId) {
    try {
      setError('')
      await loadOverview(workerId)
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  async function selectWorker(workerId: string) {
    setSelectedId(workerId)
    setError('')
    try {
      setKhata(await getWorkerKhata(workerId))
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    }
  }

  const selected = useMemo(
    () => workers.find((worker) => worker.id === selectedId) ?? null,
    [workers, selectedId],
  )

  return (
    <section className="stock-page">
      <header className="stock-header">
        <div>
          <p className="eyebrow">Piece-rate theka</p>
          <h1>Workers / Khata</h1>
          <p>
            Har worker ka ₹/toda rate, earned wages, peshgi aur pending balance
            — plain aur decorated dono stages ke liye.
          </p>
        </div>
      </header>

      {notice && <div className="form-notice">{notice}</div>}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {loading && <p>Loading worker khata…</p>}

      {!loading && workers.length === 0 && (
        <p className="empty-state">
          Pehle Masters mein workers add karein, phir yahan rate set karein.
        </p>
      )}

      {!loading && workers.length > 0 && (
        <div className="khata-layout">
          <aside className="khata-workers">
            {workers.map((worker) => (
              <button
                key={worker.id}
                type="button"
                className={worker.id === selectedId ? 'active' : ''}
                onClick={() => void selectWorker(worker.id)}
              >
                <strong>{worker.name}</strong>
                <span>{formatRupee(worker.netPosition)}</span>
                <small>
                  {worker.netPosition >= 0 ? 'Factory owes' : 'Peshgi open'}
                </small>
              </button>
            ))}
          </aside>

          <div className="khata-main">
            {selected && khata && (
              <>
                <div className="stock-totals">
                  <div className="stock-stat">
                    <span>Earned</span>
                    <strong>{formatRupee(khata.summary.earned)}</strong>
                    <small>{khata.summary.todas.toFixed(2)} toda</small>
                  </div>
                  <div className="stock-stat">
                    <span>Paid</span>
                    <strong>{formatRupee(khata.summary.paid)}</strong>
                  </div>
                  <div className="stock-stat">
                    <span>Peshgi</span>
                    <strong>{formatRupee(khata.summary.openAdvance)}</strong>
                  </div>
                  <div className="stock-stat">
                    <span>Pending</span>
                    <strong>{formatRupee(khata.summary.netPosition)}</strong>
                    <small>
                      {khata.summary.netPosition >= 0
                        ? 'Pay this worker'
                        : 'Worker owes factory'}
                    </small>
                  </div>
                </div>

                <div className="stock-tabs" role="tablist">
                  {tabs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={tab === item.id ? 'active' : ''}
                      onClick={() => setTab(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {tab === 'ledger' && <LedgerPanel khata={khata} />}
                {tab === 'rates' && masters && (
                  <RatesPanel
                    masters={masters}
                    khata={khata}
                    onDone={async (message) => {
                      setNotice(message)
                      await refresh(khata.worker.id)
                    }}
                    onError={setError}
                  />
                )}
                {tab === 'pay' && (
                  <PayPanel
                    khata={khata}
                    onDone={async (message) => {
                      setNotice(message)
                      await refresh(khata.worker.id)
                    }}
                    onError={setError}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function LedgerPanel({ khata }: { khata: WorkerKhata }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th>Detail</th>
            <th>Todas</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {khata.ledger.length === 0 && (
            <tr>
              <td colSpan={5}>No khata entries yet.</td>
            </tr>
          )}
          {khata.ledger.map((entry) => (
            <tr key={entry.id}>
              <td>{entry.occurredAt.slice(0, 10)}</td>
              <td>
                {formatType(entry.type)}
                {entry.status === 'REVERSED' ? ' (reversed)' : ''}
              </td>
              <td>{ledgerDetail(entry)}</td>
              <td>{entry.todas == null ? '—' : entry.todas}</td>
              <td>{formatRupee(entry.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RatesPanel({
  masters,
  khata,
  onDone,
  onError,
}: {
  masters: MasterData
  khata: WorkerKhata
  onDone: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const categories = masters.categories.filter((item) => item.isActive)
  const designs = masters.designs.filter((item) => item.isActive)
  const sizes = masters.sizes.filter((item) => item.isActive)
  const colors = masters.colors.filter((item) => item.isActive)
  const stages = masters.stages.filter((item) => item.isActive)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      setBusy(true)
      await createWageRate({
        workerId: khata.worker.id,
        productType: String(form.get('productType') || '') as
          | 'PLAIN'
          | 'DECORATED'
          | '',
        categoryId: String(form.get('categoryId') || ''),
        designId: String(form.get('designId') || ''),
        sizeId: String(form.get('sizeId') || ''),
        colorId: String(form.get('colorId') || ''),
        stageId: String(form.get('stageId') || ''),
        ratePerToda: Number(form.get('ratePerToda')),
        effectiveFrom: String(form.get('effectiveFrom')),
        note: String(form.get('note') || ''),
      })
      formElement.reset()
      await onDone(`Rate saved for ${khata.worker.name}`)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function disableRate(rate: WageRate) {
    try {
      setBusy(true)
      await deactivateWageRate(rate.id)
      await onDone('Rate closed')
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stock-stack">
      <form className="stock-form" onSubmit={handleSubmit}>
        <h3>Add rate (₹ / toda)</h3>
        <p>
          Blank filters apply more broadly. A design-specific rate beats a
          category default; a stage rate beats an all-stage rate.
        </p>
        <label>
          Type
          <select name="productType" defaultValue="">
            <option value="">All types</option>
            <option value="PLAIN">Plain</option>
            <option value="DECORATED">Decorated</option>
          </select>
        </label>
        <label>
          Category
          <select name="categoryId" defaultValue="">
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Design
          <select name="designId" defaultValue="">
            <option value="">All designs</option>
            {designs.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Size
          <select name="sizeId" defaultValue="">
            <option value="">All sizes</option>
            {sizes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Color
          <select name="colorId" defaultValue="">
            <option value="">All colors</option>
            {colors.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Stage
          <select name="stageId" defaultValue="">
            <option value="">All stages</option>
            {stages.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Rate per toda (₹)
          <input
            name="ratePerToda"
            type="number"
            min={0}
            step="0.01"
            required
          />
        </label>
        <label>
          Effective from
          <input
            name="effectiveFrom"
            type="date"
            defaultValue={todayIso()}
            required
          />
        </label>
        <label>
          Note <small>Optional</small>
          <textarea name="note" />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save rate'}
        </button>
      </form>

      <div className="table-wrap">
        <h3>Rate card</h3>
        <table>
          <thead>
            <tr>
              <th>Applies to</th>
              <th>₹ / toda</th>
              <th>From</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {khata.rates.length === 0 && (
              <tr>
                <td colSpan={5}>No rates yet. Add a worker-wide default first.</td>
              </tr>
            )}
            {khata.rates.map((rate) => (
              <tr key={rate.id}>
                <td>{describeRate(rate)}</td>
                <td>{formatRupee(rate.ratePerToda)}</td>
                <td>{rate.effectiveFrom.slice(0, 10)}</td>
                <td>{rate.isActive ? 'Active' : 'Closed'}</td>
                <td>
                  {rate.isActive && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void disableRate(rate)}
                    >
                      Close
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PayPanel({
  khata,
  onDone,
  onError,
}: {
  khata: WorkerKhata
  onDone: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      setBusy(true)
      await createWagePayout({
        workerId: khata.worker.id,
        kind: String(form.get('kind')) as 'PAY' | 'ADVANCE',
        method: String(form.get('method')) as 'CASH' | 'UPI' | 'BANK',
        amount: Number(form.get('amount')),
        recoverAdvance: form.get('recoverAdvance') === 'on',
        note: String(form.get('note') || ''),
      })
      formElement.reset()
      await onDone(`Payment recorded for ${khata.worker.name}`)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function reverse(id: string) {
    try {
      setBusy(true)
      await reverseWagePayout(id)
      await onDone('Payout reversed')
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stock-stack">
      <form className="stock-form" onSubmit={handleSubmit}>
        <h3>Record cash</h3>
        <p>
          Pay wages, give peshgi, or recover open peshgi from a payment. Extra
          cash above pending is stored as peshgi.
        </p>
        <label>
          Kind
          <select name="kind" defaultValue="PAY">
            <option value="PAY">Wage payment</option>
            <option value="ADVANCE">Peshgi / advance</option>
          </select>
        </label>
        <label>
          Method
          <select name="method" defaultValue="CASH">
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK">Bank</option>
          </select>
        </label>
        <label>
          Amount (₹)
          <input name="amount" type="number" min={0.01} step="0.01" required />
        </label>
        <label className="checkbox-row">
          <input name="recoverAdvance" type="checkbox" />
          Recover open peshgi from this payment
        </label>
        <label>
          Note <small>Optional</small>
          <textarea name="note" />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save voucher'}
        </button>
      </form>

      <div className="table-wrap">
        <h3>Payouts</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Voucher</th>
              <th>Kind</th>
              <th>Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {khata.payouts.length === 0 && (
              <tr>
                <td colSpan={5}>No payouts yet.</td>
              </tr>
            )}
            {khata.payouts.map((payout) => (
              <tr key={payout.id}>
                <td>{payout.occurredAt.slice(0, 10)}</td>
                <td>{payout.number}</td>
                <td>
                  {payout.kind}
                  {payout.reversedAt ? ' (reversed)' : ''}
                </td>
                <td>{formatRupee(payout.amount)}</td>
                <td>
                  {!payout.reversedAt && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reverse(payout.id)}
                    >
                      Reverse
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function describeRate(rate: WageRate) {
  const parts = [
    rate.productType,
    rate.category?.name,
    rate.design?.name,
    rate.size?.name,
    rate.color?.name,
    rate.stage?.name,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'All work'
}

function ledgerDetail(entry: WageLedgerEntry) {
  const parts = [
    entry.product
      ? `${entry.product.design.name} ${entry.product.size.name} ${entry.product.color.name}`
      : null,
    entry.stage?.name,
    entry.stockTransaction ? `#${entry.stockTransaction.number}` : null,
    entry.note,
  ].filter(Boolean)
  return parts.join(' · ') || '—'
}

function formatType(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong'
}
