/**
 * GST computation in integer paise.
 * Place of supply rule (simplified for goods with delivery/pickup in India):
 * same state code for seller and buyer → CGST + SGST (half each); different → IGST.
 */
export function computeTotals(input: {
  quantity: number;
  unitPricePaise: number;
  gstRatePercent: number;
  deliveryFeePaise: number;
  sellerStateCode: string;
  buyerStateCode: string;
}) {
  const subtotal = input.quantity * input.unitPricePaise;
  const taxable = subtotal + input.deliveryFeePaise; // delivery is part of the value of supply
  const tax = Math.round((taxable * input.gstRatePercent) / 100);
  const intra = input.sellerStateCode === input.buyerStateCode;
  const cgst = intra ? Math.floor(tax / 2) : 0;
  const sgst = intra ? tax - cgst : 0;
  const igst = intra ? 0 : tax;
  return {
    subtotalPaise: subtotal,
    cgstPaise: cgst,
    sgstPaise: sgst,
    igstPaise: igst,
    deliveryFeePaise: input.deliveryFeePaise,
    totalPaise: taxable + tax,
  };
}

export const VALID_GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;
