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
 * Real captures of the mobile app (demo data, 800x1785 WebP with transparent
 * rounded corners). The repo README shows the same files, so keep the names
 * when re-shooting a screen.
 */
export const APP_FEATURE_SLIDES: AppFeatureSlide[] = [
  {
    id: "home-search",
    headline:
      "Search nearby spares by part number, voice, barcode, or photo, and track requests and orders from one home screen",
    imageSrc: "/screenshots/app-home.webp",
    imageAlt:
      "Spare Setu home screen with search, part categories, and open request, offer, and order counts",
  },
  {
    id: "request-ai",
    headline:
      "Raise a line-down request in under 60 seconds with a box photo or Hindi/Marathi voice note",
    imageSrc: "/screenshots/app-request.webp",
    imageAlt: "Spare Setu part request form with Snap & Speak AI and Line down urgency selected",
  },
  {
    id: "smart-match",
    headline:
      "Alert the 5 best nearby suppliers first, matching SKF/FAG cross-references before auto-widening",
    imageSrc: "/screenshots/app-offers.webp",
    imageAlt: "Spare Setu request with three supplier offers showing price, distance, and pickup time",
  },
  {
    id: "scan-ocr",
    headline:
      "Scan barcodes, QR labels, and paper registers into digital stock with on-device PP-OCRv6",
    imageSrc: "/screenshots/app-stock.webp",
    imageAlt: "Spare Setu My stock screen with Scan labels, Read register, and Import CSV actions",
  },
  {
    id: "substitute",
    headline:
      "Check ISO bearing substitutes by bore, OD, width, and seal with mandatory technician approval",
    imageSrc: "/screenshots/app-substitute.webp",
    imageAlt: "Spare Setu substitute finder comparing bearing bore, outer diameter, width, and seal",
  },
  {
    id: "handover-gst",
    headline:
      "Verify delivery with a 6-digit handover code, live rider tracking, and GST-ready orders",
    imageSrc: "/screenshots/app-order.webp",
    imageAlt: "Spare Setu order ready for pickup with status timeline, seller address, and GST total",
  },
];

export const DATABRIDGE_SCREENSHOTS: DataBridgeScreenshot[] = [
  {
    id: "db-workspace",
    title: "1. Connected Shop Workspace & Live Sync Log",
    caption:
      "Connects directly to your verified Spare Setu shop account, tracks every workbook load and cloud sync event, and keeps local SQLite mappings synced.",
    imageSrc: "/screenshots/db-1-workspace.jpg",
    imageAlt:
      "DataBridge inventory sync workspace showing connected shop and cloud activity log",
  },
  {
    id: "db-sheet-preview",
    title: "2. Reads Messy & Ambiguous Excel Sheets Read-Only",
    caption:
      "Inspects real shop spreadsheets with irregular headers like DESCRIPTION, STOCK, PRICE (COL C), UNNAMED COLUMN (COL E), and BARCODE without changing your source file.",
    imageSrc: "/screenshots/db-2-sheet-preview.png",
    imageAlt:
      "DataBridge raw Excel sheet preview with 23 scanned rows and ambiguous headers",
  },
  {
    id: "db-column-mapping",
    title: "3. Map Any Column Without Hassle",
    caption:
      "Auto-matches Excel headers to standard inventory fields (Product Name, Quantity, Selling Price, Brand) with live sample values and saves your mapping in SQLite.",
    imageSrc: "/screenshots/db-3-column-mapping.jpg",
    imageAlt:
      "DataBridge column mapping screen showing required and optional fields with live sample values",
  },
  {
    id: "db-realtime-edit",
    title: "4. Excel Edits Detected & Queued Instantly",
    caption:
      "Add or edit a row in Excel (like Row 25 'new product') and DataBridge detects it immediately as a new cloud listing (POST /v1/inventory) ready to publish.",
    imageSrc: "/screenshots/db-4-realtime-new-row.jpg",
    imageAlt:
      "Microsoft Excel edit on row 25 reflected immediately in DataBridge product matching",
  },
  {
    id: "db-cloud-sync",
    title: "5. Real-Time Inventory Sync & Cloud-Linked IDs",
    caption:
      "Existing items stay linked via stable internal IDs (part-000006..part-000022) and sync quantity or price updates live to the Spare Setu app via PATCH /v1/inventory and POST /confirm.",
    imageSrc: "/screenshots/db-5-cloud-sync.jpg",
    imageAlt:
      "DataBridge full cloud-linked inventory table showing POST confirm and PATCH inventory sync actions",
  },
];
