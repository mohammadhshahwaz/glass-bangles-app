import { useEffect, useMemo, useState, type FormEvent } from 'react'

import {
  createSale,
  getMasters,
  getSales,
  reverseSale,
  type MasterData,
  type SaleRecord,
} from '../../lib/api'
import { formatNumber, formatToda } from '../../lib/format'
import '../inventory/StockPage.css'

type Tab = 'list' | 'create'

export function SalesPage() {
  const [tab, setTab] = useState<Tab>('list')
  const [masters, setMasters] = useState<MasterData | null>(null)
  const [sales, setSales] = useState<SaleRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function refresh() {
    try {
      setError('')
      const [mastersData, salesData] = await Promise.all([
        getMasters(),
        getSales(),
      ])
      setMasters(mastersData)
      setSales(salesData.sales)
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const customers = useMemo(
    () => (masters?.customers ?? []).filter((item) => item.isActive),
    [masters],
  )

  return (
    <section className="stock-page">
      <header className="stock-header">
        <div>
          <p className="eyebrow">Finished stock only</p>
          <h1>Sales</h1>
          <p>
            Customer ko kitna maal aur kitne ka becha — finished (72 ganda)
            warehouse se.
          </p>
        </div>
      </header>

      <div className="stock-tabs">
        <button
          type="button"
          className={tab === 'list' ? 'active' : ''}
          onClick={() => setTab('list')}
        >
          Sales ledger
        </button>
        <button
          type="button"
          className={tab === 'create' ? 'active' : ''}
          onClick={() => setTab('create')}
        >
          New sale
        </button>
      </div>

      {notice && <div className="form-notice">{notice}</div>}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {loading && <p>Loading sales…</p>}

      {!loading && tab === 'list' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bill</th>
                <th>Customer</th>
                <th>Qty</th>
                <th>Amount</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 && (
                <tr>
                  <td colSpan={6}>No sales yet.</td>
                </tr>
              )}
              {sales.map((sale) => {
                const pieces = sale.lines.reduce(
                  (sum, line) => sum + line.quantityPieces,
                  0,
                )
                return (
                  <tr key={sale.id}>
                    <td>
                      <strong>{sale.number}</strong>
                      <div>
                        <small>{sale.occurredAt.slice(0, 10)}</small>
                      </div>
                    </td>
                    <td>{sale.customer.name}</td>
                    <td>{formatToda(pieces, 4, 72)}</td>
                    <td>₹ {formatNumber(Number(sale.totalAmount))}</td>
                    <td>{sale.status}</td>
                    <td>
                      {sale.status === 'POSTED' && (
                        <button
                          type="button"
                          onClick={() => {
                            void reverseSale(sale.id)
                              .then(async () => {
                                setNotice(`Reversed ${sale.number}`)
                                await refresh()
                              })
                              .catch((reverseError) =>
                                setError(getErrorMessage(reverseError)),
                              )
                          }}
                        >
                          Reverse
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && tab === 'create' && masters && (
        <CreateSaleForm
          masters={masters}
          customers={customers}
          onDone={async (message) => {
            setNotice(message)
            setTab('list')
            await refresh()
          }}
          onError={setError}
        />
      )}
    </section>
  )
}

function CreateSaleForm({
  masters,
  customers,
  onDone,
  onError,
}: {
  masters: MasterData
  customers: Array<{ id: string; name: string }>
  onDone: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const designs = masters.designs.filter((item) => item.isActive)
  const sizes = masters.sizes.filter((item) => item.isActive)
  const colors = masters.colors.filter((item) => item.isActive)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      setBusy(true)
      const result = await createSale({
        customerId: String(form.get('customerId')),
        note: String(form.get('note') ?? ''),
        lines: [
          {
            designId: String(form.get('designId')),
            sizeId: String(form.get('sizeId')),
            colorId: String(form.get('colorId')),
            productType: String(form.get('productType')) as
              | 'PLAIN'
              | 'DECORATED',
            quantity: {
              toda: Number(form.get('toda') || 0),
              ganda: Number(form.get('ganda') || 0),
              pieces: Number(form.get('pieces') || 0),
              gandaPerToda: Number(form.get('gandaPerToda') || 72),
            },
            ratePerToda: Number(form.get('ratePerToda') || 0),
          },
        ],
      })
      await onDone(`Sale ${result.sale.number} posted`)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (customers.length === 0) {
    return (
      <p className="empty-state">
        Add customers in Masters before posting a sale.
      </p>
    )
  }

  return (
    <form className="stock-form" onSubmit={handleSubmit}>
      <label>
        Customer
        <select name="customerId" required defaultValue={customers[0]?.id}>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Type
        <select name="productType" defaultValue="PLAIN">
          <option value="PLAIN">Saada / plain</option>
          <option value="DECORATED">Decorated</option>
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
        Toda
        <input name="toda" type="number" min={0} defaultValue={1} />
      </label>
      <label>
        Ganda
        <input name="ganda" type="number" min={0} defaultValue={0} />
      </label>
      <label>
        Pieces
        <input name="pieces" type="number" min={0} defaultValue={0} />
      </label>
      <label>
        Stock toda size (ganda)
        <input name="gandaPerToda" type="number" min={1} defaultValue={72} />
      </label>
      <label>
        Rate ₹ / toda
        <input name="ratePerToda" type="number" min={0} step="0.01" required />
      </label>
      <label>
        Note
        <textarea name="note" />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? 'Posting…' : 'Post sale'}
      </button>
    </form>
  )
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong'
}
