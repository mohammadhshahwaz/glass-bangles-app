const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4100/api'
let currentAccessToken: string | null = null

export type AuthUser = {
  id: string
  name: string
  phone: string
  email: string | null
  roles: string[]
  tenant: {
    id: string
    name: string
    slug: string
    status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED'
    piecesPerGanda: number
    gandaPerToda: number
    factoryGandaPerToda?: number
  }
}

export type AuthSession = {
  accessToken: string
  user: AuthUser
}

type RegisterInput = {
  businessName: string
  ownerName: string
  phone: string
  email?: string
  password: string
}

type LoginInput = {
  businessSlug: string
  phone: string
  password: string
}

export type MasterResource =
  | 'categories'
  | 'designs'
  | 'sizes'
  | 'colors'
  | 'packing-types'
  | 'workers'
  | 'stages'
  | 'customers'

type BaseMaster = {
  id: string
  name: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type MasterData = {
  categories: Array<BaseMaster & { code: string | null }>
  designs: Array<
    BaseMaster & {
      code: string
      categoryId: string
      category: { id: string; name: string }
      colorIds: string[]
    }
  >
  sizes: Array<BaseMaster & { sortOrder: number }>
  colors: Array<
    BaseMaster & {
      code: string | null
      hex: string | null
      sortOrder: number
    }
  >
  packingTypes: Array<
    BaseMaster & { piecesPerGanda: number; gandaPerToda: number }
  >
  workers: Array<
    BaseMaster & { phone: string | null; address: string | null }
  >
  stages: Array<BaseMaster & { sequence: number }>
  customers: Array<
    BaseMaster & { phone: string | null; address: string | null }
  >
}

export function register(input: RegisterInput) {
  return request<AuthSession>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  }).then(captureSession)
}

export function login(input: LoginInput) {
  return request<AuthSession>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  }).then(captureSession)
}

export function refreshSession() {
  return request<AuthSession>('/auth/refresh', {
    method: 'POST',
  }).then(captureSession)
}

export function logout() {
  currentAccessToken = null
  return request<void>('/auth/logout', {
    method: 'POST',
  })
}

export type QuantityInput = {
  toda: number
  ganda: number
  pieces: number
  gandaPerToda: number
}

export type StockProduct = {
  id: string
  type: 'PLAIN' | 'DECORATED'
  category: { id: string; name: string }
  design: { id: string; name: string; code: string }
  size: { id: string; name: string }
  color: { id: string; name: string; hex: string | null }
}

export type StockBalance = {
  id: string
  quantityPieces: number
  product: StockProduct
  location: {
    id: string
    name: string
    type:
      | 'CONTROL'
      | 'FACTORY'
      | 'WAREHOUSE'
      | 'WORKER_WIP'
      | 'REJECT'
      | 'PROCESS_LOSS'
      | 'DISPATCH'
    worker: { id: string; name: string } | null
    stage: { id: string; name: string } | null
  }
}

export type LedgerLine = {
  id: string
  direction: 'IN' | 'OUT'
  quantityPieces: number
  product: StockProduct
  location: { id: string; name: string; type: string }
}

export type LedgerTransaction = {
  id: string
  number: string
  type: string
  status: 'DRAFT' | 'POSTED' | 'REVERSED'
  occurredAt: string
  note: string | null
  createdBy: { name: string }
  lines: LedgerLine[]
}

export type InventoryOverview = {
  piecesPerGanda: number
  gandaPerToda: number
  factoryGandaPerToda: number
  balances: StockBalance[]
}

type ProductSelection = {
  designId: string
  sizeId: string
  colorId: string
  productType?: 'PLAIN' | 'DECORATED'
}

export function getInventoryOverview() {
  return authenticatedRequest<InventoryOverview>('/inventory/overview', {
    method: 'GET',
  })
}

export function getInventoryLedger() {
  return authenticatedRequest<{ transactions: LedgerTransaction[] }>(
    '/inventory/ledger',
    { method: 'GET' },
  )
}

export function postOpeningStock(
  input: ProductSelection & {
    quantity: QuantityInput
    destination?: 'FACTORY' | 'FINISHED'
    note?: string
  },
) {
  return authenticatedRequest<{ transaction: { number: string } }>(
    '/inventory/opening',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function postIssueStock(
  input: ProductSelection & {
    workerId: string
    stageId: string
    quantity: QuantityInput
    note?: string
  },
) {
  return authenticatedRequest<{ transaction: { number: string } }>(
    '/inventory/issue',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function postReceiveStock(
  input: ProductSelection & {
    workerId: string
    stageId: string
    good: QuantityInput
    reject: QuantityInput
    note?: string
  },
) {
  return authenticatedRequest<{ transaction: { number: string } }>(
    '/inventory/receive',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function postStockConversion(input: {
  inputProduct: Omit<ProductSelection, 'productType'>
  outputProduct: Omit<ProductSelection, 'productType'>
  inputQuantity: QuantityInput
  outputQuantity: QuantityInput
  note?: string
}) {
  return authenticatedRequest<{
    transaction: { number: string }
    conversion: {
      inputPieces: number
      outputPieces: number
      rejectedPieces: number
    }
  }>('/inventory/conversion', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function reverseInventoryTransaction(id: string) {
  return authenticatedRequest<{ transaction: { number: string } }>(
    `/inventory/transactions/${id}/reverse`,
    { method: 'POST' },
  )
}

export type ProductionBatch = {
  id: string
  number: string
  status: 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
  issuedTodas: number
  factoryGandaPerToda: number
  stockGandaPerToda: number
  issuedPieces: number
  finishedTodas: number | null
  finishedPieces: number | null
  allowancePieces: number | null
  shortfallPieces: number | null
  startedAt: string
  completedAt: string | null
  note: string | null
  product: StockProduct
  judaiya: { id: string; name: string }
  currentWorker: { id: string; name: string }
  currentStage: { id: string; name: string; sequence: number }
}

export type ReconciliationData = {
  range: { from: string; to: string }
  factory: {
    issuedTodas: number
    wipTodas: number
    finishedTodas: number
    varianceTodas: number
    openBatches: number
    completedBatches: number
  }
  judaiya: Array<{
    workerId: string
    workerName: string
    issuedTodas: number
    wipTodas: number
    finishedTodas: number
    varianceTodas: number
    openBatches: number
    completedBatches: number
  }>
  batches: Array<{
    id: string
    number: string
    status: string
    judaiya: { id: string; name: string }
    issuedTodas: number
    finishedTodas: number | null
    startedAt: string
    completedAt: string | null
  }>
}

export type ProductionSettlement = {
  id: string
  periodStart: string
  periodEnd: string
  issuedTodas: number
  wipTodas: number
  finishedTodas: number
  varianceTodas: number
  decision: 'NONE' | 'CUT' | 'FORGIVE' | 'BONUS'
  cutPercent: string | null
  amount: string | null
  note: string | null
  createdAt: string
  worker: { id: string; name: string }
  createdBy: { id: string; name: string }
}

export type SaleRecord = {
  id: string
  number: string
  status: 'POSTED' | 'REVERSED'
  occurredAt: string
  totalAmount: string
  note: string | null
  customer: {
    id: string
    name: string
    phone: string | null
    address: string | null
  }
  createdBy: { id: string; name: string }
  lines: Array<{
    id: string
    quantityPieces: number
    unitPrice: string
    lineAmount: string
    enteredToda: number | null
    enteredGanda: number | null
    enteredPieces: number | null
    enteredGandaPerToda: number | null
    product: StockProduct
  }>
  stockTransaction: { id: string; number: string } | null
}

export function getProductionBatches(status?: 'IN_PROGRESS' | 'COMPLETED' | 'ALL') {
  const query = status ? `?status=${status}` : ''
  return authenticatedRequest<{ batches: ProductionBatch[] }>(
    `/production/batches${query}`,
    { method: 'GET' },
  )
}

export function startProductionBatch(
  input: ProductSelection & {
    judaiyaId: string
    todas: number
    note?: string
  },
) {
  return authenticatedRequest<{ batch: ProductionBatch }>(
    '/production/batches',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function handoffProductionBatch(
  batchId: string,
  input: { workerId: string; note?: string },
) {
  return authenticatedRequest<{ batch: ProductionBatch }>(
    `/production/batches/${batchId}/handoff`,
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function finishProductionBatch(
  batchId: string,
  input: { finishedTodas: number; note?: string },
) {
  return authenticatedRequest<{ batch: ProductionBatch }>(
    `/production/batches/${batchId}/finish`,
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function getProductionReconciliation(from: string, to: string) {
  return authenticatedRequest<ReconciliationData>(
    `/production/reconciliation${createDateQuery(from, to)}`,
    { method: 'GET' },
  )
}

export function getProductionSettlements() {
  return authenticatedRequest<{ settlements: ProductionSettlement[] }>(
    '/production/settlements',
    { method: 'GET' },
  )
}

export function createProductionSettlement(input: {
  workerId: string
  periodStart: string
  periodEnd: string
  decision: 'NONE' | 'CUT' | 'FORGIVE' | 'BONUS'
  cutPercent?: number
  amount?: number
  note?: string
}) {
  return authenticatedRequest<{ settlement: ProductionSettlement }>(
    '/production/settlements',
    { method: 'POST', body: JSON.stringify(input) },
  )
}

export function getSales() {
  return authenticatedRequest<{ sales: SaleRecord[] }>('/sales', {
    method: 'GET',
  })
}

export function createSale(input: {
  customerId: string
  note?: string
  lines: Array<
    ProductSelection & {
      quantity: QuantityInput
      ratePerToda: number
    }
  >
}) {
  return authenticatedRequest<{ sale: SaleRecord }>('/sales', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function reverseSale(id: string) {
  return authenticatedRequest<{ sale: SaleRecord }>(`/sales/${id}/reverse`, {
    method: 'POST',
  })
}

export type WageSummary = {
  todas: number
  earned: number
  paid: number
  advance: number
  recovery: number
  adjustment: number
  openAdvance: number
  earnedPending: number
  netPosition: number
}

export type WageWorkerRow = WageSummary & {
  id: string
  name: string
  phone: string | null
}

export type WageRate = {
  id: string
  workerId: string
  productType: 'PLAIN' | 'DECORATED' | null
  categoryId: string | null
  designId: string | null
  sizeId: string | null
  colorId: string | null
  productId: string | null
  stageId: string | null
  ratePerToda: number
  effectiveFrom: string
  effectiveTo: string | null
  isActive: boolean
  note: string | null
  worker: { id: string; name: string }
  category: { id: string; name: string } | null
  design: { id: string; name: string } | null
  size: { id: string; name: string } | null
  color: { id: string; name: string } | null
  stage: { id: string; name: string } | null
}

export type WageLedgerEntry = {
  id: string
  number: string
  type:
    | 'EARNED'
    | 'PAID'
    | 'ADVANCE'
    | 'ADVANCE_RECOVERY'
    | 'ADJUSTMENT'
    | 'REVERSAL'
  status: 'DRAFT' | 'POSTED' | 'REVERSED'
  occurredAt: string
  amount: number
  todas: number | null
  gandaPerToda: number | null
  ratePerToda: number | null
  productType: 'PLAIN' | 'DECORATED' | null
  note: string | null
  worker: { id: string; name: string }
  product: StockProduct | null
  stage: { id: string; name: string } | null
  createdBy: { id: string; name: string }
  stockTransaction: { id: string; number: string } | null
  wagePayout: { id: string; number: string } | null
}

export type WagePayout = {
  id: string
  number: string
  kind: 'PAY' | 'ADVANCE'
  method: 'CASH' | 'UPI' | 'BANK'
  amount: number
  recoverAdvance: boolean
  occurredAt: string
  note: string | null
  reversedAt: string | null
  worker: { id: string; name: string }
  createdBy: { id: string; name: string }
}

export type WorkerKhata = {
  worker: {
    id: string
    name: string
    phone: string | null
    address: string | null
    isActive: boolean
  }
  summary: WageSummary
  rates: WageRate[]
  ledger: WageLedgerEntry[]
  payouts: WagePayout[]
}

export function getWageOverview() {
  return authenticatedRequest<{ workers: WageWorkerRow[] }>('/wages/overview', {
    method: 'GET',
  })
}

export function getWorkerKhata(workerId: string, from?: string, to?: string) {
  return authenticatedRequest<WorkerKhata>(
    `/wages/workers/${workerId}${createDateQuery(from, to)}`,
    { method: 'GET' },
  )
}

export function createWageRate(input: {
  workerId: string
  productType?: 'PLAIN' | 'DECORATED' | ''
  categoryId?: string
  designId?: string
  sizeId?: string
  colorId?: string
  stageId?: string
  ratePerToda: number
  effectiveFrom: string
  note?: string
}) {
  return authenticatedRequest<{ rate: WageRate }>('/wages/rates', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function deactivateWageRate(id: string) {
  return authenticatedRequest<{ rate: WageRate }>(`/wages/rates/${id}`, {
    method: 'DELETE',
  })
}

export function createWagePayout(input: {
  workerId: string
  kind: 'PAY' | 'ADVANCE'
  method: 'CASH' | 'UPI' | 'BANK'
  amount: number
  recoverAdvance?: boolean
  note?: string
}) {
  return authenticatedRequest<{ payout: WagePayout }>('/wages/payouts', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function reverseWagePayout(id: string) {
  return authenticatedRequest<{ payout: WagePayout }>(
    `/wages/payouts/${id}/reverse`,
    { method: 'POST' },
  )
}

export type ReportData = {
  businessName: string
  piecesPerGanda: number
  gandaPerToda: number
  range: { from: string; to: string }
  summary: {
    plainStockPieces: number
    decoratedStockPieces: number
    workerPendingPieces: number
    rejectedStockPieces: number
    issuedInRangePieces: number
    receivedInRangePieces: number
    rejectedInRangePieces: number
    convertedInputPieces: number
    decoratedOutputPieces: number
    conversionWastagePieces: number
    wageTodas: number
    wageEarned: number
    wagePaid: number
    wagePending: number
  }
  currentStock: Array<{
    id: string
    productType: 'PLAIN' | 'DECORATED'
    design: string
    designCode: string
    size: string
    color: string
    quantityPieces: number
    quantityGanda: number
  }>
  workerPending: Array<{
    id: string
    worker: string
    stage: string
    design: string
    designCode: string
    size: string
    color: string
    quantityPieces: number
    quantityGanda: number
  }>
  rejectedStock: Array<{
    id: string
    design: string
    designCode: string
    size: string
    color: string
    quantityPieces: number
    quantityGanda: number
  }>
  dailyProduction: Array<{
    date: string
    issuedPieces: number
    receivedPieces: number
    rejectedPieces: number
  }>
  rejectionMovements: Array<{
    id: string
    date: string
    transactionNumber: string
    design: string
    designCode: string
    size: string
    color: string
    quantityPieces: number
    workerOrLocation: string
  }>
  conversions: Array<{
    id: string
    date: string
    transactionNumber: string
    inputDesign: string
    inputDesignCode: string
    inputSize: string
    inputColor: string
    outputDesign: string
    outputDesignCode: string
    outputSize: string
    outputColor: string
    inputPieces: number
    outputPieces: number
    rejectedPieces: number
    yieldPercent: number
  }>
  workerWages: Array<{
    workerId: string
    workerName: string
    todas: number
    earned: number
    paid: number
    advance: number
    recovery: number
    adjustment: number
    openAdvance: number
    earnedPending: number
    netPosition: number
  }>
  wageTotals: {
    todas: number
    earned: number
    paid: number
    advance: number
    recovery: number
    adjustment: number
    openAdvance: number
    earnedPending: number
    netPosition: number
  }
  ledger: Array<{
    id: string
    number: string
    type: string
    status: 'DRAFT' | 'POSTED' | 'REVERSED'
    occurredAt: string
    createdBy: string
    note: string | null
    totalPieces: number
  }>
}

export function getReports(from?: string, to?: string) {
  const query = createDateQuery(from, to)
  return authenticatedRequest<ReportData>(`/reports${query}`, {
    method: 'GET',
  })
}

export async function downloadReports(from: string, to: string) {
  const query = createDateQuery(from, to)
  const response = await authenticatedFetch(`/reports/export${query}`)
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `glass-ledger-${from}-to-${to}.xml`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function getMasters() {
  return authenticatedRequest<MasterData>('/masters', { method: 'GET' })
}

export function createMaster(
  resource: MasterResource,
  data: Record<string, unknown>,
) {
  return authenticatedRequest<{ item: unknown }>(`/masters/${resource}`, {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function updateMaster(
  resource: MasterResource,
  id: string,
  data: Record<string, unknown>,
) {
  return authenticatedRequest<{ success: true }>(
    `/masters/${resource}/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(data),
    },
  )
}

export function deactivateMaster(resource: MasterResource, id: string) {
  return authenticatedRequest<void>(`/masters/${resource}/${id}`, {
    method: 'DELETE',
  })
}

export type SubscriptionPlan = 'BASIC' | 'STANDARD' | 'BUSINESS'

export type AccountData = {
  tenant: {
    id: string
    name: string
    slug: string
    status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED'
    piecesPerGanda: number
    gandaPerToda: number
    factoryGandaPerToda: number
    createdAt: string
    subscription: {
      id: string
      plan: SubscriptionPlan
      status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED'
      trialEndsAt: string
      currentPeriodEnd: string | null
    } | null
    _count: { users: number }
  }
  plans: Record<
    SubscriptionPlan,
    { name: string; monthlyPrice: number; maxUsers: number }
  >
}

export type AccountRole = {
  id: string
  name: string
  permissions: unknown
}

export type AccountUser = {
  id: string
  name: string
  phone: string
  email: string | null
  status: 'ACTIVE' | 'DISABLED'
  createdAt: string
  roles: Array<{ role: AccountRole }>
}

export type AuditEntry = {
  id: string
  action: string
  entityType: string
  entityId: string | null
  before: unknown
  after: unknown
  ipAddress: string | null
  createdAt: string
  user: { name: string } | null
}

export function getAccount() {
  return authenticatedRequest<AccountData>('/account', {})
}

export function getAccountUsers() {
  return authenticatedRequest<{
    users: AccountUser[]
    roles: AccountRole[]
  }>('/account/users', {})
}

export function createAccountUser(input: {
  name: string
  phone: string
  email?: string
  password: string
  roleId: string
}) {
  return authenticatedRequest<{
    user: Pick<AccountUser, 'id' | 'name' | 'phone' | 'email' | 'status'>
  }>('/account/users', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateAccountUser(
  id: string,
  input: {
    name?: string
    status?: 'ACTIVE' | 'DISABLED'
    roleId?: string
    password?: string
  },
) {
  return authenticatedRequest<{ success: true }>(`/account/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function updateBusiness(input: {
  name: string
  piecesPerGanda: number
  gandaPerToda: number
  factoryGandaPerToda: number
}) {
  return authenticatedRequest<{
    tenant: Pick<
      AccountData['tenant'],
      'name' | 'piecesPerGanda' | 'gandaPerToda' | 'factoryGandaPerToda'
    >
  }>('/account/business', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function updateSubscription(plan: SubscriptionPlan) {
  return authenticatedRequest<{ subscription: NonNullable<AccountData['tenant']['subscription']> }>(
    '/account/subscription',
    { method: 'PATCH', body: JSON.stringify({ plan }) },
  )
}

export function getAuditLogs() {
  return authenticatedRequest<{ logs: AuditEntry[] }>('/account/audit', {})
}

function captureSession(session: AuthSession) {
  currentAccessToken = session.accessToken
  return session
}

function createDateQuery(from?: string, to?: string) {
  const params = new URLSearchParams()
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  const value = params.toString()
  return value ? `?${value}` : ''
}

async function authenticatedFetch(path: string) {
  let response = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { Authorization: `Bearer ${currentAccessToken ?? ''}` },
  })

  if (response.status === 401) {
    await refreshSession()
    response = await fetch(`${API_URL}${path}`, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${currentAccessToken ?? ''}` },
    })
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string }
    } | null
    throw new ApiError(
      body?.error?.message ?? 'Report download failed',
      response.status,
    )
  }

  return response
}

async function authenticatedRequest<T>(
  path: string,
  init: RequestInit,
): Promise<T> {
  try {
    return await request<T>(path, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${currentAccessToken ?? ''}`,
      },
    })
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error

    await refreshSession()
    return request<T>(path, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${currentAccessToken ?? ''}`,
      },
    })
  }
}

class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init.headers,
    },
  })

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string }
    } | null

    throw new ApiError(
      body?.error?.message ?? 'Request failed. Please try again.',
      response.status,
    )
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
