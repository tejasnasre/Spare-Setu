"use client";

import Image from "next/image";
import { X } from "lucide-react";
import { useRef, useState } from "react";
import { DATABRIDGE_SCREENSHOTS } from "@/config/media";

export function DataBridge() {
  const [selected, setSelected] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const shot = DATABRIDGE_SCREENSHOTS[selected];

  return (
    <section id="databridge" className="databridge wrap" aria-labelledby="databridge-title">
      <h2 id="databridge-title">Keep your stock in Excel</h2>
      <p className="databridge-intro">
        DataBridge is a Windows app that reads your workbook and keeps your
        Spare Setu listings up to date.
      </p>

      <button
        type="button"
        className="databridge-stage"
        onClick={() => dialog.current?.showModal()}
        aria-label={`Enlarge screenshot: ${shot.title}`}
      >
        <Image src={shot.imageSrc} alt={shot.imageAlt} width={shot.width} height={shot.height} />
      </button>

      <div className="databridge-choices" role="group" aria-label="DataBridge screenshots">
        {DATABRIDGE_SCREENSHOTS.map((item, i) => (
          <button key={item.id} type="button" aria-pressed={i === selected} onClick={() => setSelected(i)}>
            <Image src={item.imageSrc} alt="" width={item.width} height={item.height} />
            <span>{item.title}</span>
          </button>
        ))}
      </div>
      <p className="databridge-caption" aria-live="polite">{shot.caption}</p>

      {/* Native dialog: Escape closes it and focus returns to the screenshot. */}
      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={shot.title}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <button type="button" className="icon-button" onClick={() => dialog.current?.close()} aria-label="Close screenshot">
          <X size={20} />
        </button>
        {/* Wider than a phone on purpose, so the text is readable. Scrolls sideways. */}
        <div className="lightbox-scroll" tabIndex={0} role="group" aria-label="Screenshot, scroll to see all of it">
          <Image src={shot.imageSrc} alt={shot.imageAlt} width={shot.width} height={shot.height} />
        </div>
      </dialog>
    </section>
  );
}
