/**
 * Real captures of the Android app with demo data. Full screens are 800x1785
 * WebP with transparent rounded corners. The repo README shows the same files,
 * so keep the names when re-shooting a screen.
 */
export interface AppScreen {
  src: string;
  alt: string;
}

export const APP_SCREENS = {
  home: {
    src: "/screenshots/app-home.webp",
    alt: "Spare Setu home screen with search, part categories, and open request, offer and order counts",
  },
  request: {
    src: "/screenshots/app-request.webp",
    alt: "Part request form with Line down selected for conveyor bearing 6205-2RS",
  },
  offers: {
    src: "/screenshots/app-offers.webp",
    alt: "Offers for a bearing request with price, distance and pickup time",
  },
  order: {
    src: "/screenshots/app-order.webp",
    alt: "Order ready for pickup with status, seller address and GST total",
  },
  search: {
    src: "/screenshots/app-search.webp",
    alt: "Search results for 6205 bearings with photos, prices and sellers",
  },
  stock: {
    src: "/screenshots/app-stock.webp",
    alt: "My stock screen with Add stock, Scan labels, Read register and Import CSV",
  },
  substituteOffer: {
    src: "/screenshots/app-substitute-offer.webp",
    alt: "Offer for a 6205-ZZ bearing. Inner diameter 25 mm, outer diameter 52 mm and width 15 mm match. The seal differs, so technician approval is required.",
  },
  privateSeller: {
    src: "/screenshots/app-private-seller.webp",
    alt: "Order card with the seller name hidden, marked Verified by Spare Setu and waiting for the seller to confirm",
  },
} satisfies Record<string, AppScreen>;

export const ORDER_STEPS = [
  {
    title: "Post the request",
    body: "Name the part or let AI fill the form from a photo and a voice note. Mark it Line down to alert sellers within 30 km.",
    screen: APP_SCREENS.request,
  },
  {
    title: "Compare the offers",
    body: "Each one shows price, distance, condition and pickup time. The fastest is marked.",
    screen: APP_SCREENS.offers,
  },
  {
    title: "Collect the part",
    body: "Follow the order and see the GST total. A 6-digit code confirms the handover.",
    screen: APP_SCREENS.order,
  },
] satisfies { title: string; body: string; screen: AppScreen }[];

export interface DataBridgeScreenshot {
  id: string;
  title: string;
  caption: string;
  imageSrc: string;
  imageAlt: string;
  width: number;
  height: number;
}

export const DATABRIDGE_SCREENSHOTS: DataBridgeScreenshot[] = [
  {
    id: "db-realtime-edit",
    title: "Edit in Excel",
    caption: "Add or change a row in Excel. DataBridge spots the change and gets it ready to publish.",
    imageSrc: "/screenshots/db-4-realtime-new-row.jpg",
    imageAlt: "A new row in Microsoft Excel shown in DataBridge product matching",
    width: 2000,
    height: 1092,
  },
  {
    id: "db-column-mapping",
    title: "Match your columns",
    caption:
      "Your headers can say anything. DataBridge suggests a match, shows a sample value beside it and remembers your choice.",
    imageSrc: "/screenshots/db-3-column-mapping.jpg",
    imageAlt: "DataBridge column mapping with required and optional fields and sample values",
    width: 2000,
    height: 778,
  },
  {
    id: "db-sheet-preview",
    title: "Preview the sheet",
    caption: "Check the rows DataBridge found before anything is sent, even when some columns have no name.",
    imageSrc: "/screenshots/db-2-sheet-preview.png",
    imageAlt: "DataBridge preview of an Excel sheet with 23 rows and unclear headers",
    width: 1998,
    height: 910,
  },
  {
    id: "db-cloud-sync",
    title: "Sync your listings",
    caption: "Each row stays linked to its listing, so reordering the sheet does not create duplicates.",
    imageSrc: "/screenshots/db-5-cloud-sync.jpg",
    imageAlt: "DataBridge inventory table with every row linked to a Spare Setu listing",
    width: 2000,
    height: 1080,
  },
  {
    id: "db-workspace",
    title: "See what happened",
    caption: "The workspace shows your connected shop and a log of every workbook and sync.",
    imageSrc: "/screenshots/db-1-workspace.jpg",
    imageAlt: "DataBridge workspace with a connected shop and an activity log",
    width: 2000,
    height: 1060,
  },
];
