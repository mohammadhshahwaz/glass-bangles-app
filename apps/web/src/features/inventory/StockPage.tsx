import { useEffect, useMemo, useState, type FormEvent } from 'react'

import {
  getInventoryLedger,
  getInventoryOverview,
  getMasters,
  postIssueStock,
  postOpeningStock,
  postReceiveStock,
  reverseInventoryTransaction,
  type InventoryOverview,
  type LedgerTransaction,
  type MasterData,
  type QuantityInput,
} from '../../lib/api'
import { formatNumber, formatToda } from '../../lib/format'
import './StockPage.css'

type StockTab = 'overview' | 'opening' | 'issue' | 'receive' | 'ledger'

type BusinessType = 'PLAIN' | 'DECORATED'

const tabs: Array<{ id: StockTab; label: string }> = [
  { id: 'overview', label: 'Current stock' },
  { id: 'opening', label: 'Add stock' },
  { id: 'issue', label: 'Issue to worker' },
  { id: 'receive', label: 'Receive from worker' },
  { id: 'ledger', label: 'Ledger' },
]

const businessLabels: Record<BusinessType, string> = {
  PLAIN: 'Saada bangles',
  DECORATED: 'Decoration',
}

const transactionLabels: Record<string, string> = {
  OPENING: 'Opening stock',
  PURCHASE: 'Purchase',
  ISSUE_TO_WORKER: 'Issued to worker',
  RECEIVE_FROM_WORKER: 'Received from worker',
  STAGE_TRANSFER: 'Stage transfer',
  CONVERSION: 'Conversion',
  ADJUSTMENT: 'Adjustment',
  SALE: 'Sale',
  RETURN: 'Return',
  REVERSAL: 'Reversal',
}

export function StockPage() {
  const [tab, setTab] = useState<StockTab>('overview')
  const [business, setBusiness] = useState<BusinessType>('PLAIN')
  const [masters, setMasters] = useState<MasterData | null>(null)
  const [overview, setOverview] = useState<InventoryOverview | null>(null)
  const [ledger, setLedger] = useState<LedgerTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadAll() {
    try {
      setError('')
      const [mastersData, overviewData, ledgerData] = await Promise.all([
        getMasters(),
        getInventoryOverview(),
        getInventoryLedger(),
      ])
      setMasters(mastersData)
      setOverview(overviewData)
      setLedger(ledgerData.transactions)
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [])

  const piecesPerGanda = overview?.piecesPerGanda ?? 4
  const defaultGandaPerToda = overview?.gandaPerToda ?? 72
  const [todaSizeChoice, setTodaSizeChoice] = useState<number | null>(null)
  const gandaPerToda = todaSizeChoice ?? defaultGandaPerToda

  const todaSizeOptions = useMemo(() => {
    const sizes = new Set<number>([defaultGandaPerToda])
    for (const packing of masters?.packingTypes ?? []) {
      if (packing.isActive) sizes.add(packing.gandaPerToda)
    }
    return [...sizes].sort((a, b) => b - a)
  }, [masters, defaultGandaPerToda])

  const warehouseBalances = useMemo(
    () =>
      (overview?.balances ?? []).filter(
        (balance) =>
          balance.location.type === 'WAREHOUSE' &&
          balance.quantityPieces > 0 &&
          balance.product.type === business,
      ),
    [overview, business],
  )

  const factoryBalances = useMemo(
    () =>
      (overview?.balances ?? []).filter(
        (balance) =>
          balance.location.type === 'FACTORY' &&
          balance.quantityPieces > 0 &&
          balance.product.type === business,
      ),
    [overview, business],
  )

  const workerPending = useMemo(
    () =>
      (overview?.balances ?? []).filter(
        (balance) =>
          balance.location.type === 'WORKER_WIP' &&
          balance.quantityPieces > 0 &&
          balance.product.type === business,
      ),
    [overview, business],
  )

  const rejectedBalances = useMemo(
    () =>
      (overview?.balances ?? []).filter(
        (balance) =>
          balance.location.type === 'REJECT' &&
          balance.quantityPieces > 0 &&
          balance.product.type === business,
      ),
    [overview, business],
  )

  const factoryGandaPerToda = overview?.factoryGandaPerToda ?? 78

  async function handleReverse(transaction: LedgerTransaction) {
    setError('')
    setNotice('')
    try {
      const result = await reverseInventoryTransaction(transaction.id)
      setNotice(
        `Entry ${transaction.number} reversed (${result.transaction.number})`,
      )
      await loadAll()
    } catch (reverseError) {
      setError(getErrorMessage(reverseError))
    }
  }

  function afterPost(message: string) {
    setNotice(message)
    setTab('overview')
    void loadAll()
  }

  return (
    <div className="stock-page">
      <header className="stock-header">
        <div>
          <span className="eyebrow">{businessLabels[business]} ledger</span>
          <h1>Stock</h1>
        </div>
        <div className="stock-totals">
          <StockStat
            label="Factory (kachha)"
            pieces={sumPieces(factoryBalances)}
            piecesPerGanda={piecesPerGanda}
            gandaPerToda={factoryGandaPerToda}
          />
          <StockStat
            label="Finished (pakka)"
            pieces={sumPieces(warehouseBalances)}
            piecesPerGanda={piecesPerGanda}
            gandaPerToda={gandaPerToda}
          />
          <StockStat
            label="With workers"
            pieces={sumPieces(workerPending)}
            piecesPerGanda={piecesPerGanda}
            gandaPerToda={gandaPerToda}
          />
          <StockStat
            label="Rejected"
            pieces={sumPieces(rejectedBalances)}
            piecesPerGanda={piecesPerGanda}
            gandaPerToda={gandaPerToda}
          />
        </div>
      </header>

      <div className="stock-controls">
        <div className="business-switch" role="group" aria-label="Business type">
          {(['PLAIN', 'DECORATED'] as BusinessType[]).map((value) => (
            <button
              key={value}
              type="button"
              className={business === value ? 'active' : ''}
              onClick={() => {
                setBusiness(value)
                setNotice('')
                setError('')
              }}
            >
              {businessLabels[value]}
            </button>
          ))}
        </div>

        <label className="toda-size-picker">
          Toda size
          <select
            value={gandaPerToda}
            onChange={(event) => setTodaSizeChoice(Number(event.target.value))}
          >
            {todaSizeOptions.map((size) => (
              <option value={size} key={size}>
                {size} ganda ka toda
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav className="stock-tabs" aria-label="Stock sections">
        {tabs.map((item) => (
          <button
            key={item.id}
            className={tab === item.id ? 'active' : ''}
            type="button"
            onClick={() => {
              setTab(item.id)
              setNotice('')
              setError('')
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {notice && <div className="form-notice" role="status">{notice}</div>}
      {error && <div className="form-error" role="alert">{error}</div>}

      {loading ? (
        <p className="stock-empty">Loading stock data…</p>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="stock-overview">
              <section className="stock-panel">
                <h2>Factory / kachha stock</h2>
                <BalanceTable
                  balances={factoryBalances}
                  piecesPerGanda={piecesPerGanda}
                  gandaPerToda={factoryGandaPerToda}
                  emptyMessage="No factory stock. Add stock to Factory destination."
                />
              </section>
              <StockExplorer
                balances={warehouseBalances}
                piecesPerGanda={piecesPerGanda}
                gandaPerToda={gandaPerToda}
              />
              <section className="stock-panel">
                <h2>Pending with workers</h2>
                <BalanceTable
                  balances={workerPending}
                  piecesPerGanda={piecesPerGanda}
                  gandaPerToda={gandaPerToda}
                  showWorker
                  emptyMessage="No stock is pending with workers."
                />
              </section>
              {rejectedBalances.length > 0 && (
                <section className="stock-panel">
                  <h2>Rejected stock</h2>
                  <BalanceTable
                    balances={rejectedBalances}
                    piecesPerGanda={piecesPerGanda}
                    gandaPerToda={gandaPerToda}
                    emptyMessage=""
                  />
                </section>
              )}
            </div>
          )}

          {tab !== 'overview' && tab !== 'ledger' && masters && (
            <EntryForm
              key={`${tab}-${business}`}
              mode={tab}
              business={business}
              masters={masters}
              piecesPerGanda={piecesPerGanda}
              onPosted={afterPost}
              onError={setError}
            />
          )}

          {tab === 'ledger' && (
            <section className="stock-panel">
              <h2>Transaction history</h2>
              {ledger.length === 0 ? (
                <p className="stock-empty">No entries yet.</p>
              ) : (
                <div className="ledger-list">
                  {ledger.map((transaction) => (
                    <article
                      key={transaction.id}
                      className={`ledger-row ${transaction.status === 'REVERSED' ? 'reversed' : ''}`}
                    >
                      <div className="ledger-main">
                        <div className="ledger-title">
                          <strong>
                            {transactionLabels[transaction.type] ??
                              transaction.type}
                          </strong>
                          <span className="ledger-number">
                            {transaction.number}
                          </span>
                          {transaction.status === 'REVERSED' && (
                            <span className="ledger-badge">Reversed</span>
                          )}
                        </div>
                        <p>
                          {formatDate(transaction.occurredAt)} ·{' '}
                          {transaction.createdBy.name}
                          {transaction.note ? ` · ${transaction.note}` : ''}
                        </p>
                        <ul>
                          {transaction.lines.map((line) => (
                            <li key={line.id}>
                              <span
                                className={
                                  line.direction === 'IN'
                                    ? 'direction-in'
                                    : 'direction-out'
                                }
                              >
                                {line.direction}
                              </span>
                              {formatProduct(line.product)} ·{' '}
                              {formatQuantity(
                                line.quantityPieces,
                                piecesPerGanda,
                              )}{' '}
                              · {line.location.name}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {transaction.status === 'POSTED' &&
                        transaction.type !== 'REVERSAL' && (
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => void handleReverse(transaction)}
                          >
                            Reverse
                          </button>
                        )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

function EntryForm({
  mode,
  business,
  masters,
  piecesPerGanda,
  onPosted,
  onError,
}: {
  mode: 'opening' | 'issue' | 'receive'
  business: BusinessType
  masters: MasterData
  piecesPerGanda: number
  onPosted: (message: string) => void
  onError: (message: string) => void
}) {
  const [saving, setSaving] = useState(false)

  const activeDesigns = masters.designs.filter((item) => item.isActive)
  const activeSizes = masters.sizes.filter((item) => item.isActive)
  const activeColors = masters.colors.filter((item) => item.isActive)
  const activeWorkers = masters.workers.filter((item) => item.isActive)
  const activeStages = masters.stages.filter((item) => item.isActive)
  const packingOptions =
    masters.packingTypes.filter((item) => item.isActive).length > 0
      ? masters.packingTypes.filter((item) => item.isActive)
      : [{ id: 'default', name: '72 Ganda Toda', gandaPerToda: 72 }]

  const missingMasters: string[] = []
  if (activeDesigns.length === 0) missingMasters.push('design')
  if (activeSizes.length === 0) missingMasters.push('size')
  if (activeColors.length === 0) missingMasters.push('color')
  if (mode !== 'opening' && activeWorkers.length === 0)
    missingMasters.push('worker')
  if (mode !== 'opening' && activeStages.length === 0)
    missingMasters.push('stage')

  if (missingMasters.length > 0) {
    return (
      <section className="stock-panel">
        <h2>{titles[mode]}</h2>
        <div className="stock-empty">
          <strong>Masters incomplete</strong>
          <p>
            Pehle Masters mein {missingMasters.join(', ')} add karein, phir yeh
            entry ho payegi.
          </p>
        </div>
      </section>
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    onError('')

    const form = new FormData(event.currentTarget)
    const selection = {
      designId: String(form.get('designId')),
      sizeId: String(form.get('sizeId')),
      colorId: String(form.get('colorId')),
      productType: business,
      note: String(form.get('note') ?? '').trim(),
    }

    try {
      if (mode === 'opening') {
        const result = await postOpeningStock({
          ...selection,
          destination: String(form.get('destination') || 'FACTORY') as
            | 'FACTORY'
            | 'FINISHED',
          quantity: readQuantity(form, 'q'),
        })
        onPosted(`Opening stock posted (${result.transaction.number})`)
      } else if (mode === 'issue') {
        const result = await postIssueStock({
          ...selection,
          workerId: String(form.get('workerId')),
          stageId: String(form.get('stageId')),
          quantity: readQuantity(form, 'q'),
        })
        onPosted(`Stock issued to worker (${result.transaction.number})`)
      } else {
        const result = await postReceiveStock({
          ...selection,
          workerId: String(form.get('workerId')),
          stageId: String(form.get('stageId')),
          good: readQuantity(form, 'good'),
          reject: readQuantity(form, 'reject'),
        })
        onPosted(`Stock received from worker (${result.transaction.number})`)
      }
    } catch (submitError) {
      onError(getErrorMessage(submitError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="stock-panel">
      <h2>
        {titles[mode]} · {businessLabels[business]}
      </h2>
      <form className="stock-form" onSubmit={handleSubmit}>
        <div className="field-grid">
          <ProductSelectFields
            masters={masters}
            names={{ design: 'designId', size: 'sizeId', color: 'colorId' }}
          />
        </div>

        {mode === 'opening' && (
          <label>
            Destination
            <select name="destination" defaultValue="FACTORY">
              <option value="FACTORY">Factory / kachha stock</option>
              <option value="FINISHED">Finished / pakka warehouse</option>
            </select>
          </label>
        )}

        {mode !== 'opening' && (
          <div className="field-grid">
            <label>
              Worker
              <select name="workerId" defaultValue="" required>
                <option value="" disabled>Select worker</option>
                {activeWorkers.map((worker) => (
                  <option value={worker.id} key={worker.id}>
                    {worker.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stage
              <select name="stageId" defaultValue="" required>
                <option value="" disabled>Select stage</option>
                {activeStages.map((stage) => (
                  <option value={stage.id} key={stage.id}>{stage.name}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        {mode === 'receive' ? (
          <>
            <QuantityFields
              legend="Good quantity received"
              prefix="good"
              packingOptions={packingOptions}
              piecesPerGanda={piecesPerGanda}
            />
            <QuantityFields
              legend="Rejected / broken quantity"
              prefix="reject"
              packingOptions={packingOptions}
              piecesPerGanda={piecesPerGanda}
            />
          </>
        ) : (
          <QuantityFields
            legend="Quantity"
            prefix="q"
            packingOptions={packingOptions}
            piecesPerGanda={piecesPerGanda}
          />
        )}

        <label>
          Note <small>Optional</small>
          <input name="note" placeholder="e.g. gate pass number" />
        </label>

        <div className="stock-form-actions">
          <button type="submit" disabled={saving}>
            {saving ? 'Posting…' : 'Post entry'}
          </button>
        </div>
      </form>
    </section>
  )
}

function ProductSelectFields({
  masters,
  names,
}: {
  masters: MasterData
  names: { design: string; size: string; color: string }
}) {
  const [categoryId, setCategoryId] = useState('')
  const [designId, setDesignId] = useState('')

  const categories = masters.categories.filter((item) => item.isActive)
  const designs = masters.designs.filter(
    (item) => item.isActive && (!categoryId || item.categoryId === categoryId),
  )
  const selectedDesign = masters.designs.find((item) => item.id === designId)
  const colors = masters.colors.filter(
    (item) =>
      item.isActive &&
      (!selectedDesign ||
        selectedDesign.colorIds.length === 0 ||
        selectedDesign.colorIds.includes(item.id)),
  )
  const sizes = masters.sizes.filter((item) => item.isActive)

  return (
    <>
      <label>
        Category
        <select
          value={categoryId}
          onChange={(event) => {
            setCategoryId(event.target.value)
            setDesignId('')
          }}
        >
          <option value="">All categories</option>
          {categories.map((category) => (
            <option value={category.id} key={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Design
        <select
          name={names.design}
          value={designId}
          onChange={(event) => setDesignId(event.target.value)}
          required
        >
          <option value="" disabled>Select design</option>
          {designs.map((design) => (
            <option value={design.id} key={design.id}>
              {design.name} ({design.code}) · {design.category.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Size
        <select name={names.size} defaultValue="" required>
          <option value="" disabled>Select size</option>
          {sizes.map((size) => (
            <option value={size.id} key={size.id}>{size.name}</option>
          ))}
        </select>
      </label>
      <label>
        Color
        {selectedDesign && selectedDesign.colorIds.length > 0 && (
          <small> Design ke {colors.length} colors</small>
        )}
        <select name={names.color} defaultValue="" key={designId} required>
          <option value="" disabled>Select color</option>
          {colors.map((color) => (
            <option value={color.id} key={color.id}>{color.name}</option>
          ))}
        </select>
      </label>
    </>
  )
}

function QuantityFields({
  legend,
  prefix,
  packingOptions,
  piecesPerGanda,
}: {
  legend: string
  prefix: string
  packingOptions: Array<{ id: string; name: string; gandaPerToda: number }>
  piecesPerGanda: number
}) {
  const defaultPacking = packingOptions[0]?.gandaPerToda ?? 72
  const [quantity, setQuantity] = useState<QuantityInput>({
    toda: 0,
    ganda: 0,
    pieces: 0,
    gandaPerToda: defaultPacking,
  })

  const totalPieces =
    (quantity.toda * quantity.gandaPerToda + quantity.ganda) * piecesPerGanda +
    quantity.pieces

  return (
    <fieldset className="quantity-fieldset">
      <legend>{legend}</legend>
      <div className="field-grid quantity-grid">
        <label>
          Toda
          <input
            name={`${prefix}Toda`}
            type="number"
            min={0}
            defaultValue={0}
            onChange={(event) =>
              setQuantity((current) => ({
                ...current,
                toda: Number(event.target.value) || 0,
              }))
            }
          />
        </label>
        <label>
          Toda size
          <select
            name={`${prefix}GandaPerToda`}
            defaultValue={defaultPacking}
            onChange={(event) =>
              setQuantity((current) => ({
                ...current,
                gandaPerToda: Number(event.target.value) || 72,
              }))
            }
          >
            {packingOptions.map((packing) => (
              <option value={packing.gandaPerToda} key={packing.id}>
                {packing.gandaPerToda} ganda
              </option>
            ))}
          </select>
        </label>
        <label>
          Ganda
          <input
            name={`${prefix}Ganda`}
            type="number"
            min={0}
            defaultValue={0}
            onChange={(event) =>
              setQuantity((current) => ({
                ...current,
                ganda: Number(event.target.value) || 0,
              }))
            }
          />
        </label>
        <label>
          Pieces
          <input
            name={`${prefix}Pieces`}
            type="number"
            min={0}
            defaultValue={0}
            onChange={(event) =>
              setQuantity((current) => ({
                ...current,
                pieces: Number(event.target.value) || 0,
              }))
            }
          />
        </label>
      </div>
      <p className="quantity-total">
        Total:{' '}
        <strong>
          {formatToda(totalPieces, piecesPerGanda, quantity.gandaPerToda)}
        </strong>
        {totalPieces > 0 && ` · ${formatNumber(totalPieces)} pc`}
      </p>
    </fieldset>
  )
}

function StockExplorer({
  balances,
  piecesPerGanda,
  gandaPerToda,
}: {
  balances: InventoryOverview['balances']
  piecesPerGanda: number
  gandaPerToda: number
}) {
  const [categoryId, setCategoryId] = useState('')
  const [designId, setDesignId] = useState('')
  const [sizeId, setSizeId] = useState('')
  const [colorId, setColorId] = useState('')

  const options = useMemo(() => {
    const categories = new Map<string, string>()
    const designs = new Map<string, { name: string; categoryId: string }>()
    const sizes = new Map<string, string>()
    const colors = new Map<string, string>()
    for (const balance of balances) {
      const { category, design, size, color } = balance.product
      categories.set(category.id, category.name)
      designs.set(design.id, { name: design.name, categoryId: category.id })
      sizes.set(size.id, size.name)
      colors.set(color.id, color.name)
    }
    return { categories, designs, sizes, colors }
  }, [balances])

  const filtered = useMemo(
    () =>
      balances.filter((balance) => {
        const { product } = balance
        if (categoryId && product.category.id !== categoryId) return false
        if (designId && product.design.id !== designId) return false
        if (sizeId && product.size.id !== sizeId) return false
        if (colorId && product.color.id !== colorId) return false
        return true
      }),
    [balances, categoryId, designId, sizeId, colorId],
  )

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        categoryName: string
        pieces: number
        rows: InventoryOverview['balances']
      }
    >()
    for (const balance of filtered) {
      const key = balance.product.category.id
      const group = map.get(key)
      if (group) {
        group.pieces += balance.quantityPieces
        group.rows.push(balance)
      } else {
        map.set(key, {
          categoryName: balance.product.category.name,
          pieces: balance.quantityPieces,
          rows: [balance],
        })
      }
    }
    return [...map.values()].sort((a, b) => b.pieces - a.pieces)
  }, [filtered])

  const totalPieces = filtered.reduce(
    (total, balance) => total + balance.quantityPieces,
    0,
  )
  const hasFilter = Boolean(categoryId || designId || sizeId || colorId)

  const designOptions = [...options.designs.entries()].filter(
    ([, design]) => !categoryId || design.categoryId === categoryId,
  )

  return (
    <section className="stock-panel">
      <div className="explorer-heading">
        <h2>Finished / pakka stock</h2>
        <div className="explorer-total">
          <strong>{formatToda(totalPieces, piecesPerGanda, gandaPerToda)}</strong>
          <span>{formatNumber(totalPieces)} pc</span>
        </div>
      </div>

      <div className="explorer-filters">
        <label>
          Category
          <select
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value)
              setDesignId('')
            }}
          >
            <option value="">All categories</option>
            {[...options.categories.entries()].map(([id, name]) => (
              <option value={id} key={id}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Design
          <select
            value={designId}
            onChange={(event) => setDesignId(event.target.value)}
          >
            <option value="">All designs</option>
            {designOptions.map(([id, design]) => (
              <option value={id} key={id}>{design.name}</option>
            ))}
          </select>
        </label>
        <label>
          Size
          <select
            value={sizeId}
            onChange={(event) => setSizeId(event.target.value)}
          >
            <option value="">All sizes</option>
            {[...options.sizes.entries()].map(([id, name]) => (
              <option value={id} key={id}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Color
          <select
            value={colorId}
            onChange={(event) => setColorId(event.target.value)}
          >
            <option value="">All colors</option>
            {[...options.colors.entries()].map(([id, name]) => (
              <option value={id} key={id}>{name}</option>
            ))}
          </select>
        </label>
        {hasFilter && (
          <button
            type="button"
            className="secondary-button explorer-clear"
            onClick={() => {
              setCategoryId('')
              setDesignId('')
              setSizeId('')
              setColorId('')
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="stock-empty">
          {balances.length === 0
            ? 'Warehouse is empty. Post opening stock to begin.'
            : 'In filters ke liye koi stock nahi mila.'}
        </p>
      ) : (
        <div className="explorer-groups">
          {groups.map((group) => (
            <div className="explorer-group" key={group.categoryName}>
              <div className="explorer-group-head">
                <div>
                  <strong>{group.categoryName}</strong>
                </div>
                <span>
                  {formatToda(group.pieces, piecesPerGanda, gandaPerToda)}
                </span>
              </div>
              <div className="balance-table-wrap">
                <table className="balance-table">
                  <thead>
                    <tr>
                      <th>Design</th>
                      <th>Size</th>
                      <th>Color</th>
                      <th>Quantity</th>
                      <th>Pieces</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...group.rows]
                      .sort((a, b) => b.quantityPieces - a.quantityPieces)
                      .map((balance) => (
                        <tr key={balance.id}>
                          <td>
                            {balance.product.design.name}{' '}
                            <span className="muted-code">
                              ({balance.product.design.code})
                            </span>
                          </td>
                          <td>{balance.product.size.name}</td>
                          <td>
                            <span className="product-cell">
                              {balance.product.color.hex && (
                                <span
                                  className="color-dot"
                                  style={{ background: balance.product.color.hex }}
                                />
                              )}
                              {balance.product.color.name}
                            </span>
                          </td>
                          <td>
                            {formatToda(
                              balance.quantityPieces,
                              piecesPerGanda,
                              gandaPerToda,
                            )}
                          </td>
                          <td className="muted-code">
                            {formatNumber(balance.quantityPieces)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function BalanceTable({
  balances,
  piecesPerGanda,
  gandaPerToda,
  showWorker = false,
  emptyMessage,
}: {
  balances: InventoryOverview['balances']
  piecesPerGanda: number
  gandaPerToda: number
  showWorker?: boolean
  emptyMessage: string
}) {
  if (balances.length === 0) {
    return <p className="stock-empty">{emptyMessage}</p>
  }

  return (
    <div className="balance-table-wrap">
      <table className="balance-table">
        <thead>
          <tr>
            <th>Product</th>
            {showWorker && <th>Worker · Stage</th>}
            <th>Quantity</th>
            <th>Pieces</th>
          </tr>
        </thead>
        <tbody>
          {balances.map((balance) => (
            <tr key={balance.id}>
              <td>
                <div className="product-cell">
                  {balance.product.color.hex && (
                    <span
                      className="color-dot"
                      style={{ background: balance.product.color.hex }}
                    />
                  )}
                  <div>
                    <strong>{formatProduct(balance.product)}</strong>
                  </div>
                </div>
              </td>
              {showWorker && (
                <td>
                  {balance.location.worker?.name ?? '—'} ·{' '}
                  {balance.location.stage?.name ?? '—'}
                </td>
              )}
              <td>
                {formatToda(
                  balance.quantityPieces,
                  piecesPerGanda,
                  gandaPerToda,
                )}
              </td>
              <td className="muted-code">
                {formatNumber(balance.quantityPieces)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StockStat({
  label,
  pieces,
  piecesPerGanda,
  gandaPerToda,
}: {
  label: string
  pieces: number
  piecesPerGanda: number
  gandaPerToda: number
}) {
  return (
    <div className="stock-stat">
      <span>{label}</span>
      <strong>{formatToda(pieces, piecesPerGanda, gandaPerToda)}</strong>
      <small>{formatNumber(pieces)} pc</small>
    </div>
  )
}

const titles = {
  opening: 'Add stock',
  issue: 'Issue stock to worker',
  receive: 'Receive stock from worker',
} as const

function readQuantity(form: FormData, prefix: string): QuantityInput {
  return {
    toda: Number(form.get(`${prefix}Toda`)) || 0,
    ganda: Number(form.get(`${prefix}Ganda`)) || 0,
    pieces: Number(form.get(`${prefix}Pieces`)) || 0,
    gandaPerToda: Number(form.get(`${prefix}GandaPerToda`)) || 72,
  }
}

function sumPieces(balances: InventoryOverview['balances']) {
  return balances.reduce((total, balance) => total + balance.quantityPieces, 0)
}

function formatProduct(product: {
  type: 'PLAIN' | 'DECORATED'
  design: { name: string; code: string }
  size: { name: string }
  color: { name: string }
}) {
  const type = product.type === 'DECORATED' ? 'Decorated' : 'Plain'
  return `${type} · ${product.design.name} · Size ${product.size.name} · ${product.color.name}`
}

function formatQuantity(pieces: number, piecesPerGanda: number) {
  const ganda = Math.floor(pieces / piecesPerGanda)
  return `${pieces.toLocaleString('en-IN')} pc (${ganda.toLocaleString('en-IN')} ganda)`
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong'
}
