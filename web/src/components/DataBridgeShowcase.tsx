"use client";

import { ArrowRight, Database, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { useState } from "react";

interface SpreadsheetPreset {
  id: string;
  fileName: string;
  sheetName: string;
  headerRow: number;
  note: string;
  mappings: { excelCol: string; standardField: string; required?: boolean }[];
  previewRows: {
    internalId: string;
    productName: string;
    sku: string;
    qty: string;
    unit: string;
    price: string;
    status: "Valid" | "Warning";
    action: "New" | "Existing";
  }[];
}

const PRESETS: SpreadsheetPreset[] = [
  {
    id: "no-sku",
    fileName: "No-SKU-Tally-Export.xlsx",
    sheetName: "Closing Stock",
    headerRow: 3,
    note: "No SKU column exists. DataBridge generates stable INV-000001 IDs in SQLite so reordering rows on future imports never duplicates items.",
    mappings: [
      { excelCol: "Item Description", standardField: "Product Name", required: true },
      { excelCol: "Closing Qty", standardField: "Quantity", required: true },
      { excelCol: "(Not in sheet → Auto SQLite ID)", standardField: "SKU / Part Number" },
      { excelCol: "UOM", standardField: "Unit / UOM" },
      { excelCol: "Unit Price", standardField: "Selling Price" },
    ],
    previewRows: [
      {
        internalId: "INV-000001",
        productName: "SKF 6205-2RS Bearing",
        sku: "—",
        qty: "18",
        unit: "PCS",
        price: "₹420",
        status: "Valid",
        action: "Existing",
      },
      {
        internalId: "INV-000002",
        productName: "Proximity Sensor 12mm NPN",
        sku: "—",
        qty: "6",
        unit: "NOS",
        price: "₹950",
        status: "Valid",
        action: "New",
      },
      {
        internalId: "INV-000003",
        productName: "Hydraulic Valve 24V Coil",
        sku: "—",
        qty: "2",
        unit: "PCS",
        price: "₹2,400",
        status: "Warning",
        action: "New",
      },
    ],
  },
  {
    id: "hingna-store",
    fileName: "Hingna-Bearing-Store.xlsx",
    sheetName: "Sheet1",
    headerRow: 1,
    note: "Unusual column names ('Material Name', 'Available', 'Rate') are matched automatically using normalized synonym rules.",
    mappings: [
      { excelCol: "Material Name", standardField: "Product Name", required: true },
      { excelCol: "Available", standardField: "Quantity", required: true },
      { excelCol: "Part Code", standardField: "SKU / Part Number" },
      { excelCol: "Make", standardField: "Brand / Make" },
      { excelCol: "Rate", standardField: "Selling Price" },
    ],
    previewRows: [
      {
        internalId: "INV-000014",
        productName: "FAG Taper Roller 30206",
        sku: "30206-A",
        qty: "11",
        unit: "PCS",
        price: "₹680",
        status: "Valid",
        action: "Existing",
      },
      {
        internalId: "INV-000015",
        productName: "Fenner V-Belt A46",
        sku: "A46-FEN",
        qty: "25",
        unit: "NOS",
        price: "₹240",
        status: "Valid",
        action: "Existing",
      },
    ],
  },
  {
    id: "xlsm-macros",
    fileName: "Workshop-Stock.xlsm",
    sheetName: "Spares_Master",
    headerRow: 2,
    note: "Macro-enabled .xlsm workbooks are read without altering formulas; optional write-back creates a backup first and uses keep_vba=True.",
    mappings: [
      { excelCol: "Item", standardField: "Product Name", required: true },
      { excelCol: "Stock", standardField: "Quantity", required: true },
      { excelCol: "Part No", standardField: "SKU / Part Number" },
      { excelCol: "UOM", standardField: "Unit / UOM" },
      { excelCol: "Rack", standardField: "Warehouse / Location" },
    ],
    previewRows: [
      {
        internalId: "INV-000031",
        productName: "1/2 HP Coolant Pump Motor",
        sku: "CP-050-3PH",
        qty: "3",
        unit: "PCS",
        price: "₹4,850",
        status: "Valid",
        action: "Existing",
      },
      {
        internalId: "INV-000032",
        productName: "Oil Seal 35x52x8 Viton",
        sku: "OS-35528-V",
        qty: "40",
        unit: "PCS",
        price: "₹145",
        status: "Valid",
        action: "New",
      },
    ],
  },
];

export function DataBridgeShowcase() {
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  return (
    <section
      id="databridge"
      className="border-b border-[var(--border)] bg-[var(--bg)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--fg)] sm:text-4xl">
              DataBridge turns messy spreadsheets into live local inventory
            </h2>
            <p className="mt-3 text-base leading-7 text-[var(--muted)]">
              Many factories and dealers track stock in inconsistent Excel
              files with no SKU column. DataBridge is our Windows PySide6
              desktop app that maps arbitrary columns, allocates stable product
              IDs in SQLite, and syncs safely without breaking formulas or
              macros.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:col-span-5 lg:justify-end">
            {PRESETS.map((p) => {
              const active = p.id === preset.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPresetId(p.id)}
                  className={`rounded-[10px] border px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--default)]"
                  }`}
                >
                  {p.fileName}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Left: Column mapping window */}
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-5 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={17} className="text-[var(--success)]" />
                <span className="text-sm font-semibold text-[var(--fg)]">
                  Column Mapping
                </span>
              </div>
              <span className="font-mono text-xs text-[var(--muted)]">
                Sheet: {preset.sheetName} · Row {preset.headerRow}
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {preset.mappings.map((m) => (
                <div
                  key={m.standardField}
                  className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs"
                >
                  <div className="font-medium text-[var(--fg)]">
                    {m.standardField}
                    {m.required ? (
                      <span className="ml-1 text-[var(--accent)]">*</span>
                    ) : null}
                  </div>
                  <ArrowRight
                    size={13}
                    className="shrink-0 text-[var(--muted)]"
                  />
                  <div className="max-w-[52%] truncate rounded-[6px] border border-[var(--border)] bg-[var(--default)] px-2 py-1 font-mono text-[11px] text-[var(--fg)]">
                    {m.excelCol}
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
              {preset.note}
            </p>
          </div>

          {/* Right: Normalized preview + SQLite safety */}
          <div className="flex flex-col justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-2">
                  <Database size={17} className="text-[var(--accent)]" />
                  <span className="text-sm font-semibold text-[var(--fg)]">
                    Normalized Inventory Preview
                  </span>
                </div>
                <span className="text-xs text-[var(--muted)]">
                  Stock Reconciliation mode · Never deletes missing rows
                </span>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                      <th className="py-2 pr-3 font-medium">Internal ID</th>
                      <th className="py-2 pr-3 font-medium">Product</th>
                      <th className="py-2 pr-3 font-medium">SKU</th>
                      <th className="py-2 pr-3 font-medium">Qty</th>
                      <th className="py-2 pr-3 font-medium">Price</th>
                      <th className="py-2 pr-3 font-medium">Sync</th>
                      <th className="py-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preset.previewRows.map((row) => (
                      <tr
                        key={row.internalId}
                        className="border-b border-[var(--border)] last:border-b-0"
                      >
                        <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--fg)]">
                          {row.internalId}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-[var(--fg)]">
                          {row.productName}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[var(--muted)]">
                          {row.sku}
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--fg)]">
                          {row.qty} {row.unit}
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--fg)]">
                          {row.price}
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--muted)]">
                          {row.action}
                        </td>
                        <td
                          className={`py-2.5 text-right font-semibold ${
                            row.status === "Valid"
                              ? "text-[var(--success)]"
                              : "text-[var(--warning)]"
                          }`}
                        >
                          {row.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5 text-xs text-[var(--muted)]">
              <ShieldCheck
                size={16}
                className="mt-0.5 shrink-0 text-[var(--success)]"
              />
              <span>
                Write-back is always opt-in: DataBridge creates a backup before
                writing <code className="font-mono">Internal Product ID</code>,
                skips locked files, and verifies IDs on re-read.
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
