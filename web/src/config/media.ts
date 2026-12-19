export interface AppFeatureSlide {
  id: string;
  headline: string;
  imageSrc: string;
  imageAlt: string;
}

export interface DataBridgeScreenshot {
  id: string;
  title: string;
  caption: string;
  imageSrc: string;
  imageAlt: string;
}

/**
 * Swap `imageSrc` values here when replacing dummy placeholders with real
 * mobile app screenshots (e.g. `/screenshots/app-1.png`) and DataBridge
 * desktop captures (e.g. `/screenshots/databridge-1.png`).
 */
export const APP_FEATURE_SLIDES: AppFeatureSlide[] = [
  {
    id: "request-ai",
    headline:
      "Raise a line-down request in under 60 seconds with a box photo or Hindi/Marathi voice note",
    imageSrc: "/screenshots/app-1.svg",
    imageAlt: "Spare Setu new part request and Snap & Speak screen",
  },
  {
    id: "smart-match",
    headline:
      "Alert the 5 best nearby suppliers first, matching SKF/FAG cross-references before auto-widening",
    imageSrc: "/screenshots/app-2.svg",
    imageAlt: "Spare Setu smart match and supplier quote comparison screen",
  },
  {
    id: "scan-ocr",
    headline:
      "Scan barcodes, QR labels, and paper registers into digital stock with on-device PP-OCRv6",
    imageSrc: "/screenshots/app-3.svg",
    imageAlt: "Spare Setu barcode scan and PP-OCRv6 register intake screen",
  },
  {
    id: "substitute",
    headline:
      "Check ISO bearing substitutes by bore, OD, width, and seal with mandatory technician approval",
    imageSrc: "/screenshots/app-4.svg",
    imageAlt: "Spare Setu bearing substitute dimension comparison screen",
  },
  {
    id: "handover-gst",
    headline:
      "Verify delivery with a 6-digit handover code, live rider tracking, and GST-ready orders",
    imageSrc: "/screenshots/app-5.svg",
    imageAlt: "Spare Setu handover code, live delivery, and GST order screen",
  },
];

export const DATABRIDGE_SCREENSHOTS: DataBridgeScreenshot[] = [
  {
    id: "db-import",
    title: "Workbook & Header Detection",
    caption:
      "Opens .xlsx and .xlsm spreadsheets, detects sheets and header rows, and previews sample rows without modifying the original file.",
    imageSrc: "/screenshots/databridge-1.svg",
    imageAlt: "DataBridge workbook picker and shop login screen",
  },
  {
    id: "db-mapping",
    title: "Intelligent Column Mapping",
    caption:
      "Suggests mappings from arbitrary headers like 'Item Description', 'Closing Qty', or 'Rate' to standard inventory fields.",
    imageSrc: "/screenshots/databridge-2.svg",
    imageAlt: "DataBridge intelligent Excel column mapping screen",
  },
  {
    id: "db-matching",
    title: "SQLite Identity & Auto Product IDs",
    caption:
      "Generates stable INV-000001 IDs when sheets have no SKU column and matches products across reordered rows to prevent duplicates.",
    imageSrc: "/screenshots/databridge-3.svg",
    imageAlt: "DataBridge automatic internal product ID and duplicate matching screen",
  },
  {
    id: "db-preview",
    title: "Normalized Preview & Safe Write-Back",
    caption:
      "Shows Valid/Warning/Error status before syncing in Stock Reconciliation mode, with optional macro-safe backup write-back.",
    imageSrc: "/screenshots/databridge-4.svg",
    imageAlt: "DataBridge normalized inventory preview and sync screen",
  },
];
