export type RateCandidate = {
  id: string;
  productType: "PLAIN" | "DECORATED" | null;
  categoryId: string | null;
  designId: string | null;
  sizeId: string | null;
  colorId: string | null;
  productId: string | null;
  stageId: string | null;
  ratePerToda: { toString(): string } | number | string;
  effectiveFrom: Date;
};

export type ProductIdentity = {
  id: string;
  type: "PLAIN" | "DECORATED";
  categoryId: string;
  designId: string;
  sizeId: string;
  colorId: string;
};

export function pickWageRate(
  rates: RateCandidate[],
  product: ProductIdentity,
  stageId: string,
): RateCandidate | null {
  const matches = rates
    .filter((rate) => rateMatches(rate, product, stageId))
    .map((rate) => ({ rate, score: specificityScore(rate) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.rate.effectiveFrom.getTime() - a.rate.effectiveFrom.getTime();
    });

  return matches[0]?.rate ?? null;
}

export function rateMatches(
  rate: RateCandidate,
  product: ProductIdentity,
  stageId: string,
) {
  if (rate.productType && rate.productType !== product.type) return false;
  if (rate.categoryId && rate.categoryId !== product.categoryId) return false;
  if (rate.designId && rate.designId !== product.designId) return false;
  if (rate.sizeId && rate.sizeId !== product.sizeId) return false;
  if (rate.colorId && rate.colorId !== product.colorId) return false;
  if (rate.productId && rate.productId !== product.id) return false;
  if (rate.stageId && rate.stageId !== stageId) return false;
  return true;
}

export function specificityScore(rate: RateCandidate) {
  let score = 0;
  if (rate.stageId) score += 100;
  if (rate.productId) {
    score += 50;
    return score;
  }

  const hasDesign = Boolean(rate.designId);
  const hasSize = Boolean(rate.sizeId);
  const hasColor = Boolean(rate.colorId);
  if (hasDesign && hasSize && hasColor) score += 40;
  else if (hasDesign && hasSize) score += 30;
  else if (hasDesign) score += 20;
  else if (rate.categoryId) score += 10;
  else if (rate.productType) score += 5;
  else score += 1;
  return score;
}

export function moneyAmount(todas: number, ratePerToda: number) {
  return Math.round(todas * ratePerToda * 100) / 100;
}

export function toNumber(value: { toString(): string } | number | string) {
  return typeof value === "number" ? value : Number(value);
}
