"use client";

import { useState } from "react";
import { PhoneScreen } from "@/components/PhoneScreen";
import { ORDER_STEPS } from "@/config/media";

export function OrderSteps() {
  const [selected, setSelected] = useState(0);

  return (
    <section id="app" className="steps wrap" aria-labelledby="steps-title">
      <div className="steps-stage" aria-live="polite">
        {ORDER_STEPS.map((step, i) => (
          <div key={step.title} className="steps-screen" data-active={i === selected} aria-hidden={i !== selected}>
            <PhoneScreen screen={step.screen} />
          </div>
        ))}
      </div>
      <div className="steps-choices">
        <h2 id="steps-title">From stopped line to pickup</h2>
        <div role="group" aria-labelledby="steps-title">
          {ORDER_STEPS.map((step, i) => (
            <button key={step.title} type="button" aria-pressed={i === selected} onClick={() => setSelected(i)}>
              <strong>{step.title}</strong>
              <span>{step.body}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
