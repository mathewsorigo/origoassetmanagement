import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { parseBrDate } from "@/lib/br-date";

function toDisplay(iso: string) {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : "";
}

/** Date input that always shows dd/mm/aaaa, whatever the browser language. */
export function DateField({
  value,
  onChange,
  ...props
}: {
  value: string;
  onChange: (iso: string) => void;
  id?: string;
  "aria-label"?: string;
}) {
  const [text, setText] = useState(toDisplay(value));
  useEffect(() => {
    if (value !== parseBrDate(text)) setText(toDisplay(value));
    // only react to outside changes of the ISO value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      {...props}
      inputMode="numeric"
      placeholder="dd/mm/aaaa"
      maxLength={10}
      value={text}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
        const next = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)]
          .filter(Boolean)
          .join("/");
        setText(next);
        onChange(parseBrDate(next));
      }}
    />
  );
}
