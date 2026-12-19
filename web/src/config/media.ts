export interface AppFeatureSlide {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  bullets: string[];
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
    title: "Raise line-down requests in <60s with Snap & Speak AI",
    subtitle: "V1 Core Request + V2 Gemini Multimodal Draft",
    description:
      "Shop-floor maintenance engineers standing next to a stopped machine can snap a photo of a bearing box and record a Hindi, Marathi, or English voice note. Only a part title is required.",
    bullets: [
      "Server-side AI extracts part type, part number, brand, size, and urgency into an editable card with uncertain-field flags.",
      "Urgency presets automatically set search radius and expiry: Line down (30 km / 24 h), Urgent (25 km / 72 h), Planned (60 km / 14 d).",
      "Full manual request form stays ready immediately if AI is slow or offline.",
    ],
    imageSrc: "/screenshots/app-1.svg",
    imageAlt: "Spare Setu mobile app new part request and Snap & Speak screen",
  },
  {
    id: "smart-match",
    title: "5-best-first alert waves & cross-reference catalog",
    subtitle: "Instant local stock match + automatic radius widening",
    description:
      "Requests normalize part numbers (6205-2RS/C3 → 62052RSC3), match across equivalent brands (SKF 6205-2RSH ≡ FAG 6205-2RSR), and push alerts to nearby category dealers even without listed SKUs.",
    bullets: [
      "Wave 1 notifies the top 5 suppliers ranked by part match, distance, stock freshness, trust rating, and reply speed.",
      "Background sweeper widens radius automatically (up to Wave 4 / 150 km) if quotes do not arrive, with manual widen anytime.",
      "Buyers compare incoming offers side by side by time-to-hand, price, condition, and GST.",
    ],
    imageSrc: "/screenshots/app-2.svg",
    imageAlt: "Spare Setu mobile app smart match and supplier quote comparison screen",
  },
  {
    id: "scan-ocr",
    title: "On-device barcode/QR scan, PP-OCRv6 & stock freshness",
    subtitle: "Built for paper registers and low-effort store intake",
    description:
      "Dealers and storekeepers can photograph bills or handwritten registers and review extracted items before publishing—plus one-tap freshness confirmation so active stock ranks first.",
    bullets: [
      "On-device PP-OCRv6 reads register lines into editable inventory review rows without manual retyping.",
      "Multi-label barcode and QR scanner queues stock items or resolves part numbers straight to search.",
      "Stock recommendation engine highlights local demand gaps so dealers know what spares to keep on the shelf.",
    ],
    imageSrc: "/screenshots/app-3.svg",
    imageAlt: "Spare Setu mobile app barcode scan and PP-OCRv6 register intake screen",
  },
  {
    id: "substitute",
    title: "Rule-checked ISO bearing Substitute Finder",
    subtitle: "Dimension & seal comparison with mandatory technician approval",
    description:
      "When an exact bearing is out of stock locally, Spare Setu checks bore, outer diameter, width, and seal compatibility against manufacturer ISO 6000/6200/6300 tables.",
    bullets: [
      "Shows exact millimeter comparison rows and seal warnings (e.g. 2RS rubber seal vs. ZZ metal shield).",
      "Blocks order acceptance on substitute quotes until a maintenance engineer, owner, or admin approves.",
      "Stores the approver's name, role, timestamp, and note permanently on the order snapshot.",
    ],
    imageSrc: "/screenshots/app-4.svg",
    imageAlt: "Spare Setu mobile app bearing substitute dimension comparison screen",
  },
  {
    id: "handover-gst",
    title: "KYB verification, 6-digit handover code & live delivery",
    subtitle: "Auditable Indian B2B orders in English, मराठी, and हिन्दी",
    description:
      "Every business passes GSTIN checksum and document verification, chats stay contact-masked pre-order, and physical gate delivery is verified with a hashed 6-digit handover code.",
    bullets: [
      "Live rider booking shares browser geolocation via a tokenized /track/:token link with distance and timeline.",
      "Computes intra-state CGST+SGST and inter-state IGST in integer paise with Razorpay checkout or offline payment tracking.",
      "Full UI localization in English, Marathi (मराठी), and Hindi (हिन्दी) with role-based access control.",
    ],
    imageSrc: "/screenshots/app-5.svg",
    imageAlt: "Spare Setu mobile app handover code, live delivery, and GST order screen",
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
