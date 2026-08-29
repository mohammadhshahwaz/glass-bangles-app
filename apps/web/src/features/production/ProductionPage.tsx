import { useEffect, useMemo, useState, type FormEvent } from 'react'

import {
  createProductionSettlement,
  finishProductionBatch,
  getMasters,
  getProductionBatches,
  getProductionReconciliation,
  getProductionSettlements,
  handoffProductionBatch,
  startProductionBatch,
  type MasterData,
  type ProductionBatch,
  type ProductionSettlement,
  type ReconciliationData,
} from '../../lib/api'
import '../inventory/StockPage.css'

type Tab = 'board' | 'start' | 'reconcile'

const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'board', label: 'Production board' },
  { id: 'start', label: 'Start batch' },
  { id: 'reconcile', label: 'Reconcile / settle' },
]

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function daysAgoIso(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date.toISOString().slice(0, 10)
}

export function ProductionPage() {
  const [tab, setTab] = useState<Tab>('board')
  const [masters, setMasters] = useState<MasterData | null>(null)
  const [batches, setBatches] = useState<ProductionBatch[]>([])
  const [reconciliation, setReconciliation] =
    useState<ReconciliationData | null>(null)
  const [settlements, setSettlements] = useState<ProductionSettlement[]>([])
  const [from, setFrom] = useState(daysAgoIso(7))
  const [to, setTo] = useState(todayIso())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadBoard() {
    const [mastersData, batchesData] = await Promise.all([
      getMasters(),
      getProductionBatches('ALL'),
    ])
    setMasters(mastersData)
    setBatches(batchesData.batches)
  }

  async function loadReconcile() {
    const [recon, settlementsData] = await Promise.all([
      getProductionReconciliation(from, to),
      getProductionSettlements(),
    ])
    setReconciliation(recon)
    setSettlements(settlementsData.settlements)
  }

  async function refresh() {
    try {
      setError('')
      await loadBoard()
      if (tab === 'reconcile') await loadReconcile()
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    if (tab === 'reconcile') {
      void loadReconcile().catch((loadError) =>
        setError(getErrorMessage(loadError)),
      )
    }
  }, [tab, from, to])

  const openBatches = useMemo(
    () => batches.filter((batch) => batch.status === 'IN_PROGRESS'),
    [batches],
  )
  const stages = useMemo(
    () =>
      (masters?.stages ?? [])
        .filter((stage) => stage.isActive)
        .sort((a, b) => a.sequence - b.sequence),
    [masters],
  )
  const workers = useMemo(
    () => (masters?.workers ?? []).filter((worker) => worker.isActive),
    [masters],
  )
  const lastStageId = stages[stages.length - 1]?.id

  return (
    <section className="stock-page">
      <header className="stock-header">
        <div>
          <p className="eyebrow">Sadai → Judai → Chhatai → Chaklai</p>
          <h1>Production</h1>
          <p>
            Factory toda (78) stages se guzar ke finished stock (72) pe aata
            hai. 6 ganda normal process allowance hai.
          </p>
        </div>
        <div className="stock-totals">
          <div className="stock-stat">
            <span>Open batches</span>
            <strong>{openBatches.length}</strong>
          </div>
          <div className="stock-stat">
            <span>Open todas</span>
            <strong>
              {openBatches.reduce((sum, batch) => sum + batch.issuedTodas, 0)}
            </strong>
          </div>
        </div>
      </header>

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

      {notice && <div className="form-notice">{notice}</div>}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {loading && <p>Loading production…</p>}

      {!loading && tab === 'board' && (
        <div className="stock-grid">
          {openBatches.length === 0 && (
            <p className="empty-state">
              No open batches. Start a batch from factory stock.
            </p>
          )}
          {openBatches.map((batch) => (
            <article key={batch.id} className="stock-card">
              <header>
                <strong>{batch.number}</strong>
                <span>{batch.currentStage.name}</span>
              </header>
              <p>
                {batch.product.design.name} · {batch.product.size.name} ·{' '}
                {batch.product.color.name}
              </p>
              <p>
                Judaiya: {batch.judaiya.name} · Worker:{' '}
                {batch.currentWorker.name}
              </p>
              <p>
                Issued: {batch.issuedTodas} factory toda (
                {batch.factoryGandaPerToda} ganda)
              </p>
              <BatchActions
                batch={batch}
                workers={workers}
                isFinalStage={batch.currentStage.id === lastStageId}
                onDone={async (message) => {
                  setNotice(message)
                  await refresh()
                }}
                onError={setError}
              />
            </article>
          ))}
        </div>
      )}

      {!loading && tab === 'start' && masters && (
        <StartBatchForm
          masters={masters}
          onDone={async (message) => {
            setNotice(message)
            setTab('board')
            await refresh()
          }}
          onError={setError}
        />
      )}

      {!loading && tab === 'reconcile' && (
        <ReconcilePanel
          from={from}
          to={to}
          setFrom={setFrom}
          setTo={setTo}
          reconciliation={reconciliation}
          settlements={settlements}
          workers={workers}
          onSettled={async (message) => {
            setNotice(message)
            await loadReconcile()
          }}
          onError={setError}
        />
      )}
    </section>
  )
}

function BatchActions({
  batch,
  workers,
  isFinalStage,
  onDone,
  onError,
}: {
  batch: ProductionBatch
  workers: Array<{ id: string; name: string }>
  isFinalStage: boolean
  onDone: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const [workerId, setWorkerId] = useState(batch.currentWorker.id)
  const [finishedTodas, setFinishedTodas] = useState(batch.issuedTodas)
  const [busy, setBusy] = useState(false)

  async function handoff() {
    try {
      setBusy(true)
      await handoffProductionBatch(batch.id, { workerId })
      await onDone(`Batch ${batch.number} moved to next stage`)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function finish() {
    try {
      setBusy(true)
      await finishProductionBatch(batch.id, { finishedTodas })
      await onDone(
        `Batch ${batch.number} finished to stock (${finishedTodas} toda)`,
      )
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (isFinalStage) {
    return (
      <div className="inline-actions">
        <label>
          Finished stock todas
          <input
            type="number"
            min={1}
            max={batch.issuedTodas}
            value={finishedTodas}
            onChange={(event) => setFinishedTodas(Number(event.target.value))}
          />
        </label>
        <button type="button" disabled={busy} onClick={() => void finish()}>
          Finish to stock
        </button>
      </div>
    )
  }

  return (
    <div className="inline-actions">
      <label>
        Next worker
        <select
          value={workerId}
          onChange={(event) => setWorkerId(event.target.value)}
        >
          {workers.map((worker) => (
            <option key={worker.id} value={worker.id}>
              {worker.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" disabled={busy} onClick={() => void handoff()}>
        Handoff to next stage
      </button>
    </div>
  )
}

function StartBatchForm({
  masters,
  onDone,
  onError,
}: {
  masters: MasterData
  onDone: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const designs = masters.designs.filter((item) => item.isActive)
  const sizes = masters.sizes.filter((item) => item.isActive)
  const colors = masters.colors.filter((item) => item.isActive)
  const workers = masters.workers.filter((item) => item.isActive)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      setBusy(true)
      const result = await startProductionBatch({
        judaiyaId: String(form.get('judaiyaId')),
        designId: String(form.get('designId')),
        sizeId: String(form.get('sizeId')),
        colorId: String(form.get('colorId')),
        productType: 'PLAIN',
        todas: Number(form.get('todas')),
        note: String(form.get('note') ?? ''),
      })
      formElement.reset()
      await onDone(`Started batch ${result.batch.number}`)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (workers.length === 0 || designs.length === 0) {
    return (
      <p className="empty-state">
        Add workers and designs in Masters before starting production.
      </p>
    )
  }

  return (
    <form className="stock-form" onSubmit={handleSubmit}>
      <label>
        Judaiya
        <select name="judaiyaId" required defaultValue={workers[0]?.id}>
          {workers.map((worker) => (
            <option key={worker.id} value={worker.id}>
              {worker.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Design
        <select name="designId" required defaultValue={designs[0]?.id}>
          {designs.map((design) => (
            <option key={design.id} value={design.id}>
              {design.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Size
        <select name="sizeId" required defaultValue={sizes[0]?.id}>
          {sizes.map((size) => (
            <option key={size.id} value={size.id}>
              {size.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Color
        <select name="colorId" required defaultValue={colors[0]?.id}>
          {colors.map((color) => (
            <option key={color.id} value={color.id}>
              {color.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Factory todas (78 ganda each)
        <input name="todas" type="number" min={1} defaultValue={1} required />
      </label>
      <label>
        Note <small>Optional</small>
        <textarea name="note" />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? 'Starting…' : 'Start from factory'}
      </button>
    </form>
  )
}

function ReconcilePanel({
  from,
  to,
  setFrom,
  setTo,
  reconciliation,
  settlements,
  workers,
  onSettled,
  onError,
}: {
  from: string
  to: string
  setFrom: (value: string) => void
  setTo: (value: string) => void
  reconciliation: ReconciliationData | null
  settlements: ProductionSettlement[]
  workers: Array<{ id: string; name: string }>
  onSettled: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)

  async function handleSettle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      setBusy(true)
      await createProductionSettlement({
        workerId: String(form.get('workerId')),
        periodStart: from,
        periodEnd: to,
        decision: String(form.get('decision')) as
          | 'NONE'
          | 'CUT'
          | 'FORGIVE'
          | 'BONUS',
        cutPercent: Number(form.get('cutPercent') || 0) || undefined,
        amount: Number(form.get('amount') || 0) || undefined,
        note: String(form.get('note') ?? ''),
      })
      formElement.reset()
      await onSettled('Settlement saved')
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stock-stack">
      <div className="inline-actions">
        <label>
          From
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
      </div>

      {reconciliation && (
        <>
          <div className="stock-totals">
            <div className="stock-stat">
              <span>Factory issued</span>
              <strong>{reconciliation.factory.issuedTodas}</strong>
              <small>toda</small>
            </div>
            <div className="stock-stat">
              <span>WIP</span>
              <strong>{reconciliation.factory.wipTodas}</strong>
              <small>toda</small>
            </div>
            <div className="stock-stat">
              <span>Finished</span>
              <strong>{reconciliation.factory.finishedTodas}</strong>
              <small>toda</small>
            </div>
            <div className="stock-stat">
              <span>Variance</span>
              <strong>{reconciliation.factory.varianceTodas}</strong>
              <small>finished + WIP − issued</small>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Judaiya</th>
                  <th>Issued</th>
                  <th>WIP</th>
                  <th>Finished</th>
                  <th>Variance</th>
                </tr>
              </thead>
              <tbody>
                {reconciliation.judaiya.map((row) => (
                  <tr key={row.workerId}>
                    <td>{row.workerName}</td>
                    <td>{row.issuedTodas}</td>
                    <td>{row.wipTodas}</td>
                    <td>{row.finishedTodas}</td>
                    <td>{row.varianceTodas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <form className="stock-form" onSubmit={handleSettle}>
        <h3>Owner settlement</h3>
        <p>
          Variance pe cut % / maaf / bonus owner decide karta hai — system
          sirf record rakhta hai.
        </p>
        <label>
          Judaiya
          <select name="workerId" required>
            {workers.map((worker) => (
              <option key={worker.id} value={worker.id}>
                {worker.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Decision
          <select name="decision" defaultValue="NONE">
            <option value="NONE">None</option>
            <option value="CUT">Cut</option>
            <option value="FORGIVE">Forgive</option>
            <option value="BONUS">Bonus</option>
          </select>
        </label>
        <label>
          Cut %
          <input name="cutPercent" type="number" min={0} max={100} step="0.01" />
        </label>
        <label>
          Amount (₹)
          <input name="amount" type="number" min={0} step="0.01" />
        </label>
        <label>
          Note
          <textarea name="note" />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save settlement'}
        </button>
      </form>

      <div className="table-wrap">
        <h3>Recent settlements</h3>
        <table>
          <thead>
            <tr>
              <th>Judaiya</th>
              <th>Period</th>
              <th>Variance</th>
              <th>Decision</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {settlements.map((item) => (
              <tr key={item.id}>
                <td>{item.worker.name}</td>
                <td>
                  {item.periodStart.slice(0, 10)} → {item.periodEnd.slice(0, 10)}
                </td>
                <td>{item.varianceTodas}</td>
                <td>
                  {item.decision}
                  {item.cutPercent ? ` (${item.cutPercent}%)` : ''}
                </td>
                <td>{item.amount ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong'
}
