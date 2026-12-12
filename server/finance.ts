/**
 * Income calculation rules for Ibrahim Connect.
 *
 * Each package (and therefore each transaction) uses exactly ONE income model, so a
 * transaction is never counted as both a full margin and a commission:
 *
 *   margin      →  gross margin     = selling price − supplier cost
 *   commission  →  commission income = eligible transaction value × agreed commission rate
 *
 * Only SUCCESSFUL transactions count towards revenue and earnings.
 */
import { randomBytes } from "node:crypto";

export type IncomeModel = "margin" | "commission";

export function computeIncome(input: {
  incomeModel: string;
  sellingPriceKobo: number;
  supplierCostKobo: number;
  commissionRateBp: number;
}) {
  if (input.incomeModel === "commission") {
    return {
      incomeModel: "commission" as IncomeModel,
      marginKobo: 0,
      commissionKobo: Math.round((input.sellingPriceKobo * input.commissionRateBp) / 10_000),
    };
  }
  return {
    incomeModel: "margin" as IncomeModel,
    marginKobo: input.sellingPriceKobo - input.supplierCostKobo,
    commissionKobo: 0,
  };
}

/** Demo transaction reference, e.g. ICD-20261212-7KQ4XZ ("D" marks demonstration). */
export function demoReference(date = new Date()) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let code = "";
  for (const b of bytes) code += alphabet[b % alphabet.length];
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, "");
  return `ICD-${ymd}-${code}`;
}
