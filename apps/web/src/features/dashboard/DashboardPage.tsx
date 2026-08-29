import { useEffect, useMemo, useState } from 'react'

import { getReports, type AuthSession, type ReportData } from '../../lib/api'
import { formatNumber, formatRupee, formatToda } from '../../lib/format'
import './DashboardPage.css'

type DashboardPageId = 'stock' | 'masters' | 'reports' | 'wages' | 'production'

const COLORS = {
  plain: '#8a4b2a',
  decorated: '#d7b56d',
  pending: '#4f7c68',
  rejected: '#b5524a',
  issued: '#8a4b2a',
  received: '#3d7a5a',
  earned: '#8a4b2a',
  paid: '#4f7c68',
  wagePending: '#c4893a',
}

const setupSteps = [
  ['Business profile', 'Configure tenant-level stock settings'],
  ['Designs and sizes', 'Add product combinations used by your business'],
  ['Workers and stages', 'Create cutting, joint and folding workflows'],
  ['Opening stock', 'Post the first auditable ledger transaction'],
] as const

export function DashboardPage({
  session,
  onNavigate,
}: {
  session: AuthSession
  onNavigate: (page: DashboardPageId) => void
}) {
  const [report, setReport] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getReports()
      .then(setReport)
      .catch(() => setReport(null))
      .finally(() => setLoading(false))
  }, [])

  const formatCard = (pieces: number | undefined) => {
    if (pieces === undefined || !report) return 'Loading…'
    return formatToda(pieces, report.piecesPerGanda, report.gandaPerToda)
  }

  const summary = [
    {
      label: 'Saada stock',
      value: formatCard(report?.summary.plainStockPieces),
      detail: 'Available in warehouse',
    },
    {
      label: 'Decoration stock',
      value: formatCard(report?.summary.decoratedStockPieces),
      detail: 'Available in warehouse',
    },
    {
      label: 'Worker pending',
      value: formatCard(report?.summary.workerPendingPieces),
      detail: 'Currently with workers',
    },
    {
      label: 'Rejected stock',
      value: formatCard(report?.summary.rejectedStockPieces),
      detail: 'Current rejected balance',
    },
  ]

  const stockSlices = useMemo(() => {
    if (!report) return []
    return [
      { label: 'Saada', value: report.summary.plainStockPieces, color: COLORS.plain },
      {
        label: 'Decorated',
        value: report.summary.decoratedStockPieces,
        color: COLORS.decorated,
      },
      {
        label: 'Worker WIP',
        value: report.summary.workerPendingPieces,
        color: COLORS.pending,
      },
      {
        label: 'Rejected',
        value: report.summary.rejectedStockPieces,
        color: COLORS.rejected,
      },
    ]
  }, [report])

  const dailyBars = useMemo(() => {
    const rows = [...(report?.dailyProduction ?? [])].sort((a, b) =>
      a.date.localeCompare(b.date),
    )
    return rows.slice(-14).map((row) => ({
      label: formatShortDate(row.date),
      issued: row.issuedPieces,
      received: row.receivedPieces,
      rejected: row.rejectedPieces,
    }))
  }, [report])

  const wageBars = useMemo(() => {
    return [...(report?.workerWages ?? [])]
      .sort((a, b) => Math.abs(b.netPosition) - Math.abs(a.netPosition))
      .slice(0, 8)
      .map((row) => ({
        label: row.workerName,
        earned: row.earned,
        paid: row.paid,
        pending: row.netPosition,
      }))
  }, [report])

  const pendingByWorker = useMemo(() => {
    const totals = new Map<string, number>()
    for (const row of report?.workerPending ?? []) {
      totals.set(row.worker, (totals.get(row.worker) ?? 0) + row.quantityPieces)
    }
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, value]) => ({ label, value, color: COLORS.pending }))
  }, [report])

  return (
    <div className="dashboard-home">
      <header className="topbar">
        <div>
          <span className="eyebrow">
            {session.user.name} · {session.user.roles.join(', ')}
          </span>
          <h1>Stock overview</h1>
          <p className="dashboard-period">
            {report
              ? `${report.range.from} se ${report.range.to} tak ka visual snapshot`
              : 'Is mahine ka visual snapshot'}
          </p>
        </div>
        <div className="dashboard-actions">
          <button type="button" onClick={() => onNavigate('reports')}>
            Full reports
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => onNavigate('stock')}
          >
            Add opening stock
          </button>
        </div>
      </header>

      <div className="business-code">
        <span>Your business login code</span>
        <strong>{session.user.tenant.slug}</strong>
        <small>
          Save this code. It is required with your phone number when signing in.
        </small>
      </div>

      <section className="summary-grid" aria-label="Stock summary">
        {summary.map((item) => (
          <article className="summary-card" key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small>{item.detail}</small>
          </article>
        ))}
      </section>

      {loading && <p className="dashboard-loading">Loading charts…</p>}

      {!loading && report && (
        <>
          <section className="chart-grid">
            <article className="panel chart-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Stock mix</span>
                  <h2>Kahan kitna maal hai</h2>
                </div>
              </div>
              <DonutChart
                slices={stockSlices}
                centerLabel={`${formatNumber(
                  Math.floor(
                    stockSlices.reduce((sum, slice) => sum + slice.value, 0) /
                      Math.max(
                        1,
                        report.piecesPerGanda * report.gandaPerToda,
                      ),
                  ),
                )} toda`}
                centerHint="Total tracked"
              />
            </article>

            <article className="panel chart-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">This month</span>
                  <h2>Daily issue vs receive</h2>
                </div>
              </div>
              <GroupedBarChart
                rows={dailyBars}
                series={[
                  { key: 'issued', label: 'Issued', color: COLORS.issued },
                  { key: 'received', label: 'Received', color: COLORS.received },
                  { key: 'rejected', label: 'Rejected', color: COLORS.rejected },
                ]}
                emptyText="Is mahine abhi koi issue/receive nahi hua."
              />
            </article>
          </section>

          <section className="chart-grid">
            <article className="panel chart-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Workers</span>
                  <h2>Pending stock by worker</h2>
                </div>
              </div>
              <HorizontalBars
                rows={pendingByWorker.map((row) => ({
                  label: row.label,
                  value: row.value,
                  color: row.color,
                  display: formatToda(
                    row.value,
                    report.piecesPerGanda,
                    report.gandaPerToda,
                  ),
                }))}
                emptyText="Kisi worker ke paas pending stock nahi hai."
              />
            </article>

            <article className="panel chart-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Khata</span>
                  <h2>Worker wages this month</h2>
                </div>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => onNavigate('wages')}
                >
                  Open khata
                </button>
              </div>
              <GroupedBarChart
                rows={wageBars}
                series={[
                  { key: 'earned', label: 'Earned', color: COLORS.earned },
                  { key: 'paid', label: 'Paid', color: COLORS.paid },
                  { key: 'pending', label: 'Pending', color: COLORS.wagePending },
                ]}
                formatValue={formatRupee}
                emptyText="Is mahine koi wage entry nahi hai."
              />
            </article>
          </section>
        </>
      )}

      <section className="content-grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Getting started</span>
              <h2>Complete initial setup</h2>
            </div>
            <span className="progress">0 / {setupSteps.length}</span>
          </div>

          <ol className="setup-list">
            {setupSteps.map(([title, detail], index) => (
              <li key={title}>
                <span className="step-number">{index + 1}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{detail}</p>
                </div>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    if (index === 1 || index === 2) onNavigate('masters')
                    if (index === 3) onNavigate('stock')
                  }}
                >
                  Configure
                </button>
              </li>
            ))}
          </ol>
        </article>

        <aside className="panel ledger-note">
          <span className="eyebrow">Ledger status</span>
          <h2>
            {report?.ledger.length
              ? `${report.ledger.length} entries this month`
              : 'No transactions this month'}
          </h2>
          <p>
            Charts current warehouse, worker WIP, daily movements aur khata se
            bante hain. Detail ke liye Reports kholen.
          </p>
          <div className="formula">
            <span>Current stock</span>
            <strong>Total IN − Total OUT</strong>
          </div>
        </aside>
      </section>
    </div>
  )
}

function DonutChart({
  slices,
  centerLabel,
  centerHint,
}: {
  slices: Array<{ label: string; value: number; color: string }>
  centerLabel: string
  centerHint: string
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  const radius = 68
  const stroke = 22
  const circ = 2 * Math.PI * radius
  let offset = 0

  if (total <= 0) {
    return <p className="chart-empty">Stock mix dikhane ke liye pehle opening stock add karein.</p>
  }

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 200 200" className="donut-svg" role="img" aria-label="Stock mix">
        <circle
          cx="100"
          cy="100"
          r={radius}
          fill="none"
          stroke="#efeae3"
          strokeWidth={stroke}
        />
        {slices
          .filter((slice) => slice.value > 0)
          .map((slice) => {
            const length = (slice.value / total) * circ
            const circle = (
              <circle
                key={slice.label}
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={stroke}
                strokeDasharray={`${length} ${circ - length}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
                transform="rotate(-90 100 100)"
              >
                <title>
                  {slice.label}: {formatNumber(slice.value)} pieces
                </title>
              </circle>
            )
            offset += length
            return circle
          })}
        <text x="100" y="96" textAnchor="middle" className="donut-center">
          {centerLabel}
        </text>
        <text x="100" y="114" textAnchor="middle" className="donut-hint">
          {centerHint}
        </text>
      </svg>
      <ul className="chart-legend">
        {slices.map((slice) => (
          <li key={slice.label}>
            <span style={{ background: slice.color }} />
            <strong>{slice.label}</strong>
            <small>{formatNumber(slice.value)} pc</small>
          </li>
        ))}
      </ul>
    </div>
  )
}

function GroupedBarChart({
  rows,
  series,
  emptyText,
  formatValue = formatNumber,
}: {
  rows: Array<Record<string, string | number>>
  series: Array<{ key: string; label: string; color: string }>
  emptyText: string
  formatValue?: (value: number) => string
}) {
  if (rows.length === 0) {
    return <p className="chart-empty">{emptyText}</p>
  }

  const width = 640
  const height = 220
  const pad = { top: 12, right: 8, bottom: 36, left: 8 }
  const innerWidth = width - pad.left - pad.right
  const innerHeight = height - pad.top - pad.bottom
  const maxValue = Math.max(
    1,
    ...rows.flatMap((row) =>
      series.map((item) => Math.abs(Number(row[item.key] ?? 0))),
    ),
  )
  const groupWidth = innerWidth / rows.length
  const barWidth = Math.max(4, (groupWidth - 10) / series.length)

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="bar-svg"
        role="img"
        aria-label="Comparison chart"
      >
        {[0.25, 0.5, 0.75, 1].map((tick) => (
          <line
            key={tick}
            x1={pad.left}
            x2={width - pad.right}
            y1={pad.top + innerHeight * (1 - tick)}
            y2={pad.top + innerHeight * (1 - tick)}
            className="chart-gridline"
          />
        ))}
        {rows.map((row, rowIndex) => {
          const groupX = pad.left + rowIndex * groupWidth
          return (
            <g key={String(row.label)}>
              {series.map((item, seriesIndex) => {
                const value = Number(row[item.key] ?? 0)
                const barHeight = (Math.abs(value) / maxValue) * innerHeight
                const x = groupX + 5 + seriesIndex * barWidth
                const y = pad.top + innerHeight - barHeight
                return (
                  <rect
                    key={item.key}
                    x={x}
                    y={y}
                    width={Math.max(3, barWidth - 2)}
                    height={barHeight}
                    rx="2"
                    fill={item.color}
                    opacity={value < 0 ? 0.55 : 1}
                  >
                    <title>
                      {row.label} · {item.label}: {formatValue(value)}
                    </title>
                  </rect>
                )
              })}
              <text
                x={groupX + groupWidth / 2}
                y={height - 10}
                textAnchor="middle"
                className="chart-tick"
              >
                {truncate(String(row.label), 8)}
              </text>
            </g>
          )
        })}
      </svg>
      <ul className="chart-legend">
        {series.map((item) => (
          <li key={item.key}>
            <span style={{ background: item.color }} />
            <strong>{item.label}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function HorizontalBars({
  rows,
  emptyText,
}: {
  rows: Array<{ label: string; value: number; color: string; display: string }>
  emptyText: string
}) {
  if (rows.length === 0) {
    return <p className="chart-empty">{emptyText}</p>
  }

  const maxValue = Math.max(1, ...rows.map((row) => row.value))

  return (
    <div className="hbar-list">
      {rows.map((row) => (
        <div className="hbar-row" key={row.label}>
          <div className="hbar-meta">
            <strong>{row.label}</strong>
            <small>{row.display}</small>
          </div>
          <div className="hbar-track">
            <div
              className="hbar-fill"
              style={{
                width: `${(row.value / maxValue) * 100}%`,
                background: row.color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

function formatShortDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}
