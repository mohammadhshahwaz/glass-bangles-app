const numberFormat = new Intl.NumberFormat('en-IN')

export function formatNumber(value: number) {
  return numberFormat.format(value)
}

/**
 * Pieces ko toda + ganda + pieces mein todta hai (pieces canonical unit rehte hain).
 * Toda size tenant ki gandaPerToda setting se aata hai.
 */
export function formatToda(
  pieces: number,
  piecesPerGanda: number,
  gandaPerToda: number,
) {
  const safePiecesPerGanda = piecesPerGanda > 0 ? piecesPerGanda : 4
  const safeGandaPerToda = gandaPerToda > 0 ? gandaPerToda : 72

  const totalGanda = Math.floor(pieces / safePiecesPerGanda)
  const loosepieces = pieces % safePiecesPerGanda
  const toda = Math.floor(totalGanda / safeGandaPerToda)
  const ganda = totalGanda % safeGandaPerToda

  const parts: string[] = []
  if (toda > 0) parts.push(`${numberFormat.format(toda)} toda`)
  if (ganda > 0) parts.push(`${numberFormat.format(ganda)} ganda`)
  if (loosepieces > 0) parts.push(`${numberFormat.format(loosepieces)} pc`)

  if (parts.length === 0) return '0 toda'
  return parts.join(' ')
}

const rupeeFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

export function formatRupee(value: number) {
  return rupeeFormat.format(value)
}
