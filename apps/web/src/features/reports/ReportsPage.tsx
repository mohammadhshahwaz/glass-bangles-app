import { useEffect, useMemo, useState } from 'react'

import {
  downloadReports,
  getReports,
  type ReportData,
} from '../../lib/api'
import { formatRupee } from '../../lib/format'
import './ReportsPage.css'

type ReportTab =
  | 'summary'
  | 'stock'
  | 'workers'
  | 'wages'
  | 'production'
  | 'rejections'
  | 'conversions'
  | 'ledger'

const tabs: Array<{ id: ReportTab; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'stock', label: 'Current stock' },
  { id: 'workers', label: 'Worker pending' },
  { id: 'wages', label: 'Worker wages' },
  { id: 'production', label: 'Daily production' },
  { id: 'rejections', label: 'Rejections' },
  { id: 'conversions', label: 'Conversions' },
  { id: 'ledger', label: 'Ledger' },
]

export function ReportsPage() {
  const initialRange = getInitialRange()
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [tab, setTab] = useState<ReportTab>('summary')
  const [search, setSearch] = useState('')
  const [report, setReport] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  async function loadReport(nextFrom = from, nextTo = to) {
    setLoading(true)
    setError('')
    try {
      setReport(await getReports(nextFrom, nextTo))
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadReport(initialRange.from, initialRange.to)
    // The initial report should load only once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const normalizedSearch = search.trim().toLowerCase()

  const currentStock = useMemo(
    () =>
      (report?.currentStock ?? []).filter((row) =>
        includesSearch(
          [row.productType, row.design, row.designCode, row.size, row.color],
          normalizedSearch,
        ),
      ),
    [report, normalizedSearch],
  )

  const workerPending = useMemo(
    () =>
      (report?.workerPending ?? []).filter((row) =>
        includesSearch(
          [
            row.worker,
            row.stage,
            row.design,
            row.designCode,
            row.size,
            row.color,
          ],
          normalizedSearch,
        ),
      ),
    [report, normalizedSearch],
  )

  const rejections = useMemo(
    () =>
      (report?.rejectionMovements ?? []).filter((row) =>
        includesSearch(
          [
            row.transactionNumber,
            row.design,
            row.designCode,
            row.size,
            row.color,
          ],
          normalizedSearch,
        ),
      ),
    [report, normalizedSearch],
  )

  const conversions = useMemo(
    () =>
      (report?.conversions ?? []).filter((row) =>
        includesSearch(
          [
            row.transactionNumber,
            row.inputDesign,
            row.inputDesignCode,
            row.inputSize,
            row.inputColor,
            row.outputDesign,
            row.outputDesignCode,
            row.outputSize,
            row.outputColor,
          ],
          normalizedSearch,
        ),
      ),
    [report, normalizedSearch],
  )

  async function handleExport() {
    setExporting(true)
    setError('')
    try {
      await downloadReports(from, to)
    } catch (exportError) {
      setError(getErrorMessage(exportError))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="reports-page">
      <header className="reports-header">
        <div>
          <span className="eyebrow">Business intelligence</span>
          <h1>Reports</h1>
          <p>Stock, workers aur production ko ek jagah analyze karein.</p>
        </div>
        <button type="button" disabled={exporting} onClick={handleExport}>
          {exporting ? 'Preparing Excel…' : 'Export Excel'}
        </button>
      </header>

      <section className="report-filters">
        <label>
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            min={from}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <button type="button" onClick={() => void loadReport()}>
          Apply dates
        </button>
        {tab !== 'summary' && tab !== 'production' && (
          <label className="report-search">
            Search
            <input
              value={search}
              placeholder="Design, size, color, worker…"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        )}
      </section>

      <nav className="report-tabs" aria-label="Report types">
        {tabs.map((item) => (
          <button
            key={item.id}
            className={tab === item.id ? 'active' : ''}
            type="button"
            onClick={() => {
              setTab(item.id)
              setSearch('')
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {error && <div className="form-error" role="alert">{error}</div>}

      {loading || !report ? (
        <p className="report-empty">Loading reports…</p>
      ) : (
        <>
          {tab === 'summary' && <SummaryReport report={report} />}

          {tab === 'stock' && (
            <ReportTable
              title="Current warehouse stock"
              subtitle="Design, size aur color ke hisaab se available stock"
              headers={['Type', 'Design', 'Code', 'Size', 'Color', 'Pieces', 'Ganda']}
              rows={currentStock.map((row) => [
                row.productType,
                row.design,
                row.designCode,
                row.size,
                row.color,
                formatNumber(row.quantityPieces),
                formatNumber(row.quantityGanda),
              ])}
            />
          )}

          {tab === 'workers' && (
            <ReportTable
              title="Worker pending stock"
              subtitle="Har worker aur stage par abhi kitna maal pending hai"
              headers={[
                'Worker',
                'Stage',
                'Design',
                'Code',
                'Size',
                'Color',
                'Pieces',
                'Ganda',
              ]}
              rows={workerPending.map((row) => [
                row.worker,
                row.stage,
                row.design,
                row.designCode,
                row.size,
                row.color,
                formatNumber(row.quantityPieces),
                formatNumber(row.quantityGanda),
              ])}
            />
          )}

          {tab === 'wages' && (
            <ReportTable
              title="Worker wages"
              subtitle={`${report.range.from} to ${report.range.to}`}
              headers={[
                'Worker',
                'Todas',
                'Earned',
                'Paid',
                'Peshgi',
                'Adjustment',
                'Net pending',
              ]}
              rows={(report.workerWages ?? []).map((row) => [
                row.workerName,
                row.todas.toFixed(2),
                formatRupee(row.earned),
                formatRupee(row.paid),
                formatRupee(row.openAdvance),
                formatRupee(row.adjustment),
                formatRupee(row.netPosition),
              ])}
            />
          )}

          {tab === 'production' && (
            <ReportTable
              title="Daily production"
              subtitle={`${report.range.from} to ${report.range.to}`}
              headers={['Date', 'Issued', 'Good received', 'Rejected']}
              rows={report.dailyProduction.map((row) => [
                formatDate(row.date),
                formatNumber(row.issuedPieces),
                formatNumber(row.receivedPieces),
                formatNumber(row.rejectedPieces),
              ])}
            />
          )}

          {tab === 'rejections' && (
            <ReportTable
              title="Rejection movements"
              subtitle="Selected date range mein receive hua rejected/broken maal"
              headers={['Date', 'Entry', 'Design', 'Code', 'Size', 'Color', 'Pieces']}
              rows={rejections.map((row) => [
                formatDate(row.date),
                row.transactionNumber,
                row.design,
                row.designCode,
                row.size,
                row.color,
                formatNumber(row.quantityPieces),
              ])}
            />
          )}

          {tab === 'conversions' && (
            <ReportTable
              title="Plain to decorated conversions"
              subtitle="Input, decorated output, wastage aur yield percentage"
              headers={[
                'Date',
                'Entry',
                'Plain design',
                'Plain size',
                'Plain color',
                'Decorated design',
                'Decorated size',
                'Decorated color',
                'Input',
                'Output',
                'Wastage',
                'Yield',
              ]}
              rows={conversions.map((row) => [
                formatDate(row.date),
                row.transactionNumber,
                row.inputDesign,
                row.inputSize,
                row.inputColor,
                row.outputDesign,
                row.outputSize,
                row.outputColor,
                formatNumber(row.inputPieces),
                formatNumber(row.outputPieces),
                formatNumber(row.rejectedPieces),
                `${row.yieldPercent.toFixed(1)}%`,
              ])}
            />
          )}

          {tab === 'ledger' && (
            <ReportTable
              title="Stock ledger"
              subtitle="Selected date range ki auditable entry history"
              headers={['Date', 'Entry', 'Type', 'Status', 'User', 'Pieces', 'Note']}
              rows={report.ledger
                .filter((row) =>
                  includesSearch(
                    [row.number, row.type, row.status, row.createdBy, row.note ?? ''],
                    normalizedSearch,
                  ),
                )
                .map((row) => [
                  formatDateTime(row.occurredAt),
                  row.number,
                  formatType(row.type),
                  row.status,
                  row.createdBy,
                  formatNumber(row.totalPieces),
                  row.note ?? '—',
                ])}
            />
          )}
        </>
      )}
    </div>
  )
}

function SummaryReport({ report }: { report: ReportData }) {
  const { summary, piecesPerGanda } = report
  const cards = [
    ['Plain stock', summary.plainStockPieces],
    ['Decorated stock', summary.decoratedStockPieces],
    ['Worker pending', summary.workerPendingPieces],
    ['Rejected stock', summary.rejectedStockPieces],
  ] as const

  return (
    <div className="report-summary">
      <section className="summary-report-grid">
        {cards.map(([label, pieces]) => (
          <article key={label}>
            <span>{label}</span>
            <strong>{formatNumber(pieces)} pieces</strong>
            <small>{formatNumber(Math.floor(pieces / piecesPerGanda))} ganda</small>
          </article>
        ))}
      </section>

      <section className="report-panel range-performance">
        <div>
          <span className="eyebrow">Selected period</span>
          <h2>{report.range.from} to {report.range.to}</h2>
        </div>
        <div className="performance-grid">
          <PerformanceStat label="Issued" pieces={summary.issuedInRangePieces} />
          <PerformanceStat label="Good received" pieces={summary.receivedInRangePieces} />
          <PerformanceStat label="Rejected" pieces={summary.rejectedInRangePieces} />
          <PerformanceStat
            label="Recovery rate"
            value={
              summary.issuedInRangePieces > 0
                ? `${(
                    (summary.receivedInRangePieces /
                      summary.issuedInRangePieces) *
                    100
                  ).toFixed(1)}%`
                : '—'
            }
          />
        </div>
      </section>

      {summary.convertedInputPieces > 0 && (
        <section className="report-panel range-performance">
          <div>
            <span className="eyebrow">Decoration conversion</span>
            <h2>Plain → Decorated</h2>
          </div>
          <div className="performance-grid">
            <PerformanceStat
              label="Plain input"
              pieces={summary.convertedInputPieces}
            />
            <PerformanceStat
              label="Decorated output"
              pieces={summary.decoratedOutputPieces}
            />
            <PerformanceStat
              label="Wastage"
              pieces={summary.conversionWastagePieces}
            />
            <PerformanceStat
              label="Yield"
              value={`${(
                (summary.decoratedOutputPieces /
                  summary.convertedInputPieces) *
                100
              ).toFixed(1)}%`}
            />
          </div>
        </section>
      )}

      <section className="report-panel range-performance">
        <div>
          <span className="eyebrow">Worker wages</span>
          <h2>Khata for selected period</h2>
        </div>
        <div className="performance-grid">
          <PerformanceStat
            label="Todas completed"
            value={formatNumber(summary.wageTodas ?? 0)}
          />
          <PerformanceStat
            label="Earned"
            value={formatRupee(summary.wageEarned ?? 0)}
          />
          <PerformanceStat
            label="Paid"
            value={formatRupee(summary.wagePaid ?? 0)}
          />
          <PerformanceStat
            label="Net pending"
            value={formatRupee(summary.wagePending ?? 0)}
          />
        </div>
      </section>
    </div>
  )
}

function PerformanceStat({
  label,
  pieces,
  value,
}: {
  label: string
  pieces?: number
  value?: string
}) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value ?? `${formatNumber(pieces ?? 0)} pc`}</strong>
    </div>
  )
}

function ReportTable({
  title,
  subtitle,
  headers,
  rows,
}: {
  title: string
  subtitle: string
  headers: string[]
  rows: string[][]
}) {
  return (
    <section className="report-panel">
      <div className="report-table-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <span>{rows.length} rows</span>
      </div>
      {rows.length === 0 ? (
        <p className="report-empty">Is report mein abhi koi data nahi hai.</p>
      ) : (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                {headers.map((header) => <th key={header}>{header}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`${row[0]}-${rowIndex}`}>
                  {row.map((cell, cellIndex) => (
                    <td key={`${headers[cellIndex]}-${cellIndex}`}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function getInitialRange() {
  const today = new Date()
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  return { from: inputDate(monthStart), to: inputDate(today) }
}

function inputDate(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function includesSearch(values: string[], search: string) {
  if (!search) return true
  return values.some((value) => value.toLowerCase().includes(search))
}

function formatNumber(value: number) {
  return value.toLocaleString('en-IN')
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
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
