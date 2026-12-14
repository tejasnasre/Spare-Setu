import type { TargetBarcodeFormat } from "react-native-vision-camera-barcode-scanner";

/**
 * Part cartons carry whatever the seller's ERP prints: GS1 DataMatrix, Code 128,
 * ITF-14 on shipping boxes, QR on newer labels, EAN/UPC on repackaged retail
 * stock. Rather than guess, ask MLKit for every format it knows.
 */
export const PART_LABEL_FORMATS: TargetBarcodeFormat[] = ["all-formats"];

/**
 * Turn raw scanner output into something worth searching for.
 *
 * - GS1 codes prefix the payload with a symbology identifier (`]C1`, `]Q3`…).
 * - GS1-128 separates variable-length fields with a 0x1D group separator; the
 *   part number is the first field, the rest is batch/date/qty noise.
 * - Faded labels occasionally decode with stray control characters or padding.
 */
export function partCodeFromScan(raw: string): string {
  return raw
    .split(/[\u001d\u001e]/)[0]
    .replace(/^\][A-Za-z0-9]{2}/, "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
