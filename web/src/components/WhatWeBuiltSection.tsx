"use client";

import {
  Camera,
  CheckCircle2,
  FileCheck2,
  Lock,
  Mic,
  QrCode,
  ScanText,
  Truck,
} from "lucide-react";
import { useState } from "react";

type BuiltTabId = "snap_speak" | "scan_ocr" | "orders_trust";

const TABS: {
  id: BuiltTabId;
  label: string;
  summary: string;
  facts: string[];
}[] = [
  {
    id: "snap_speak",
    label: "Snap & Speak AI",
    summary:
      "Snap a photo of a bearing box and record a Hindi, Marathi, or English voice note. Gemini multimodal extraction returns a structured, editable request draft.",
    facts: [
      "Server-side extraction runs on POST /v1/ai/request-draft; API keys never live on the phone.",
      "Highlights uncertain fields and prompts for a clearer photo when markings are blurry.",
      "Manual form stays editable below as a fallback if AI times out or is offline.",
    ],
  },
  {
    id: "scan_ocr",
    label: "Scan & Register OCR",
    summary:
      "Build digital stock without manual typing using multi-label barcode/QR scanning, on-device PP-OCRv6 register reading, or CSV import.",
    facts: [
      "Barcode & QR scanner captures multiple labels sequentially into stock review drafts.",
      "On-device PP-OCRv6 parses handwritten or printed register lines into editable rows.",
      "One-tap 'Still in stock' freshness check ranks verified shelf stock ahead of stale entries.",
    ],
  },
  {
    id: "orders_trust",
    label: "KYB, Handover & GST",
    summary:
      "Indian B2B verification and order snapshots protect buyers, dealers, and procurement teams from leakage and invoice errors.",
    facts: [
      "GSTIN checksum validation, PAN derivation, and Udyam document review.",
      "Phone numbers and emails stay masked in chat until an order exists.",
      "6-digit SHA-256 handover code, live /track/:token rider map, Razorpay checkout, and CGST+SGST / IGST in integer paise.",
    ],
  },
];

export function WhatWeBuiltSection() {
  const [activeTab, setActiveTab] = useState<BuiltTabId>("snap_speak");
  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <section id="what-we-built" className="piece-4">
      <h2 className="heading text-[var(--fg)]">
        Built for shop floors and dealers
      </h2>

      <div className="records">
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-[10px] border px-4 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--default)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-6 lg:col-span-5">
            <div>
              <h3 className="text-xl font-bold text-[var(--fg)]">
                {current.label}
              </h3>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                {current.summary}
              </p>
              <ul className="mt-5 space-y-3">
                {current.facts.map((fact) => (
                  <li key={fact} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2
                      size={16}
                      className="mt-0.5 shrink-0 text-[var(--success-text)]"
                    />
                    <span className="leading-6 text-[var(--fg)]">{fact}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 border-t border-[var(--border)] pt-4 text-xs text-[var(--muted)]">
              Full mobile UI localized in English, मराठी, and हिन्दी with
              per-role permissions (Maintenance, Procurement, Storekeeper,
              Sales).
            </div>
          </div>

          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-7">
            {activeTab === "snap_speak" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <span className="text-sm font-semibold text-[var(--fg)]">
                    Snap & Speak AI Draft
                  </span>
                  <span className="text-xs font-medium text-[var(--muted)]">
                    Gemini multimodal extraction
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <Camera
                      size={18}
                      className="shrink-0 text-[var(--accent-text)]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--fg)]">
                        Attached photo
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        bearing-box-6205.jpg
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <Mic
                      size={18}
                      className="shrink-0 text-[var(--accent-text)]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--fg)]">
                        Voice note (Hindi)
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        &ldquo;6205 2RS do piece chahiye, line band hai&rdquo;
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--fg)]">
                      Extracted editable request
                    </span>
                    <span className="rounded-[6px] bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--fg)]">
                      Review before sending
                    </span>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="text-[var(--muted)]">Part title</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--fg)]">
                        Ball Bearing 6205-2RS
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Part number</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-[var(--fg)]">
                        6205-2RS
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Quantity</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--fg)]">
                        2 pcs
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Urgency</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--danger-text)]">
                        Line down (30 km)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Brand (uncertain)</dt>
                      <dd className="mt-0.5 font-medium text-[var(--warning-text)]">
                        Check nameplate
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--muted)]">Equivalents</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--success-text)]">
                        Accepted
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            ) : null}

            {activeTab === "scan_ocr" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <span className="text-sm font-semibold text-[var(--fg)]">
                    Register OCR & Multi-Label Intake
                  </span>
                  <span className="text-xs font-medium text-[var(--muted)]">
                    On-device PP-OCRv6 & QR
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <QrCode
                      size={18}
                      className="shrink-0 text-[var(--accent-text)]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--fg)]">
                        Deep-link part QR
                      </p>
                      <p className="break-all font-mono text-xs text-[var(--muted)]">
                        sparesetu://product/6205-2rs
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <ScanText
                      size={18}
                      className="shrink-0 text-[var(--accent-text)]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--fg)]">
                        Parsed register rows
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        3 items queued for confirmation
                      </p>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-[10px] border border-[var(--border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--default)] text-[var(--muted)]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Parsed title</th>
                        <th className="px-3 py-2 font-medium">Part no.</th>
                        <th className="px-3 py-2 font-medium">Qty</th>
                        <th className="px-3 py-2 font-medium">Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium text-[var(--fg)]">
                          SKF Deep Groove Bearing
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--muted)]">
                          6205-2RSH
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--fg)]">
                          14
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--fg)]">
                          ₹420
                        </td>
                      </tr>
                      <tr className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium text-[var(--fg)]">
                          Omron Inductive Sensor
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--muted)]">
                          E2B-M12KS04
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--fg)]">
                          4
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--fg)]">
                          ₹1,350
                        </td>
                      </tr>
                      <tr className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium text-[var(--fg)]">
                          Fenner V-Belt B52
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--muted)]">
                          B52-CLASSIC
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--fg)]">
                          9
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--fg)]">
                          ₹310
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {activeTab === "orders_trust" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <span className="text-sm font-semibold text-[var(--fg)]">
                    Order Timeline, Handover & Tax Snapshot
                  </span>
                  <span className="text-xs font-medium text-[var(--muted)]">
                    SHA-256 handover + GST
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
                      <FileCheck2
                        size={15}
                        className="text-[var(--success-text)]"
                      />
                      KYB verified
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      GSTIN checksum + Udyam + shop licence checked.
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
                      <Lock size={15} className="text-[var(--accent-text)]" />
                      Handover code
                    </div>
                    <p className="mt-1 font-mono text-sm font-bold text-[var(--fg)]">
                      482 910
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      6-digit hash check at gate
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
                      <Truck size={15} className="text-[var(--accent-text)]" />
                      Live rider link
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Browser geolocation via tokenized /track/:token page.
                    </p>
                  </div>
                </div>

                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--fg)]">
                      Immutable GST order breakdown (integer paise)
                    </span>
                    <span className="text-[var(--muted)]">
                      Intra-state MH (CGST 9% + SGST 9%)
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3 text-xs sm:grid-cols-4">
                    <div>
                      <span className="text-[var(--muted)]">Parts (×2)</span>
                      <p className="font-semibold text-[var(--fg)]">₹840.00</p>
                    </div>
                    <div>
                      <span className="text-[var(--muted)]">Rider delivery</span>
                      <p className="font-semibold text-[var(--fg)]">₹120.00</p>
                    </div>
                    <div>
                      <span className="text-[var(--muted)]">CGST + SGST</span>
                      <p className="font-semibold text-[var(--fg)]">₹172.80</p>
                    </div>
                    <div>
                      <span className="text-[var(--muted)]">Invoice total</span>
                      <p className="font-bold text-[var(--fg)]">₹1,132.80</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
