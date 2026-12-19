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
    qty: string;
    unit: string;
    price: string;
    status: "Valid" | "Warning";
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
      { excelCol: "Auto SQLite ID", standardField: "SKU / Part Number" },
      { excelCol: "UOM", standardField: "Unit / UOM" },
      { excelCol: "Unit Price", standardField: "Selling Price" },
    ],
    previewRows: [
      {
        internalId: "INV-000001",
        productName: "SKF 6205-2RS Bearing",
        qty: "18",
        unit: "PCS",
        price: "₹420",
        status: "Valid",
      },
      {
        internalId: "INV-000002",
        productName: "Proximity Sensor 12mm NPN",
        qty: "6",
        unit: "NOS",
        price: "₹950",
        status: "Valid",
      },
      {
        internalId: "INV-000003",
        productName: "Hydraulic Valve 24V Coil",
        qty: "2",
        unit: "PCS",
        price: "₹2,400",
        status: "Warning",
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
        qty: "11",
        unit: "PCS",
        price: "₹680",
        status: "Valid",
      },
      {
        internalId: "INV-000015",
        productName: "Fenner V-Belt A46",
        qty: "25",
        unit: "NOS",
        price: "₹240",
        status: "Valid",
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
        qty: "3",
        unit: "PCS",
        price: "₹4,850",
        status: "Valid",
      },
      {
        internalId: "INV-000032",
        productName: "Oil Seal 35x52x8 Viton",
        qty: "40",
        unit: "PCS",
        price: "₹145",
        status: "Valid",
      },
    ],
  },
];

export function DataBridgeShowcase() {
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  return (
    <section id="databridge" className="piece-6">
      <h2 className="heading text-[var(--fg)]">
        Sync messy Excel stock safely
      </h2>

      {/* .work: Left equal-scale panel (Excel Input & Column Mapping) */}
      <div className="work rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet
              size={17}
              className="text-[var(--success-text)]"
            />
            <span className="text-sm font-semibold text-[var(--fg)]">
              1. Pick workbook & map columns
            </span>
          </div>
          <span className="text-xs text-[var(--muted)]">
            {preset.sheetName} · Row {preset.headerRow}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => {
            const active = p.id === preset.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPresetId(p.id)}
                className={`rounded-[8px] border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--bg)]"
                }`}
              >
                {p.fileName}
              </button>
            );
          })}
        </div>

        <div className="mt-4 space-y-2">
          {preset.mappings.map((m) => (
            <div
              key={m.standardField}
              className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
            >
              <div className="font-medium text-[var(--fg)]">
                {m.standardField}
                {m.required ? (
                  <span className="ml-1 text-[var(--accent-text)]">*</span>
                ) : null}
              </div>
              <ArrowRight
                size={13}
                className="shrink-0 text-[var(--muted)]"
              />
              <div className="max-w-[52%] truncate rounded-[6px] border border-[var(--border)] bg-[var(--default)] px-2 py-0.5 font-mono text-xs text-[var(--fg)]">
                {m.excelCol}
              </div>
            </div>
          ))}
        </div>

        <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
          {preset.note}
        </p>
      </div>

      {/* .other: Right equal-scale panel (Normalized Output & SQLite IDs) */}
      <div className="other flex flex-col justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Database size={17} className="text-[var(--accent-text)]" />
              <span className="text-sm font-semibold text-[var(--fg)]">
                2. Normalized SQLite & API sync
              </span>
            </div>
            <span className="text-xs text-[var(--muted)]">
              Stock Reconciliation mode
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                  <th className="whitespace-nowrap py-2 pr-3 font-medium">
                    Internal ID
                  </th>
                  <th className="py-2 pr-3 font-medium">Product</th>
                  <th className="whitespace-nowrap py-2 pr-3 font-medium">
                    Qty
                  </th>
                  <th className="whitespace-nowrap py-2 pr-3 font-medium">
                    Price
                  </th>
                  <th className="whitespace-nowrap py-2 text-right font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {preset.previewRows.map((row) => (
                  <tr
                    key={row.internalId}
                    className="border-b border-[var(--border)] last:border-b-0"
                  >
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono font-semibold text-[var(--fg)]">
                      {row.internalId}
                    </td>
                    <td className="min-w-[140px] py-2.5 pr-3 font-medium text-[var(--fg)]">
                      {row.productName}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--fg)]">
                      {row.qty} {row.unit}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--fg)]">
                      {row.price}
                    </td>
                    <td
                      className={`whitespace-nowrap py-2.5 text-right font-semibold ${
                        row.status === "Valid"
                          ? "text-[var(--success-text)]"
                          : "text-[var(--warning-text)]"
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
            className="mt-0.5 shrink-0 text-[var(--success-text)]"
          />
          <span>
            Optional write-back creates a backup before adding{" "}
            <code className="font-mono text-[var(--fg)]">
              Internal Product ID
            </code>
            , skips locked files, and never deletes missing rows automatically.
          </span>
        </div>
      </div>
    </section>
  );
}
