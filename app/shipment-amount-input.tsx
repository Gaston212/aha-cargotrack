"use client";

import { useLayoutEffect, useRef, useState } from "react";

const amountFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatShipmentAmount(value: number) {
  return amountFormat.format(value);
}

export function ShipmentAmountInput({ value, onValueChange, minimum = 0 }: {
  value: string | number | null;
  onValueChange: (value: string) => void;
  minimum?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (caret.current == null) return;
    inputRef.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  return <input
    ref={inputRef}
    type="text"
    inputMode="decimal"
    value={draft ?? (value == null || value === "" ? "" : formatShipmentAmount(Number(value)))}
    onChange={(event) => {
      const input = event.currentTarget;
      const raw = input.value.replace(/,/g, "");
      const amount = Number(raw);
      if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})?$/.test(raw) || !Number.isFinite(amount) || (raw !== "" && amount < minimum)) {
        input.setCustomValidity(`Enter an amount of at least ${formatShipmentAmount(minimum)} with up to two decimal places.`);
        setDraft(input.value);
        return;
      }
      input.setCustomValidity("");
      const [whole, fraction] = raw.split(".");
      const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      const formatted = fraction === undefined ? grouped : `${grouped}.${fraction}`;
      let characters = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/,/g, "").length;
      let position = 0;
      while (position < formatted.length && characters > 0) {
        if (formatted[position] !== ",") characters--;
        position++;
      }
      // Deleting only a separator can leave React's displayed value unchanged.
      if (formatted === draft) {
        input.value = formatted;
        input.setSelectionRange(position, position);
      } else {
        caret.current = position;
        setDraft(formatted);
      }
      onValueChange(raw === "" ? "" : String(amount));
    }}
    onBlur={(event) => { if (event.currentTarget.validity.valid) setDraft(null); }}
  />;
}
