import { money } from "../utils/format";
import React, { useEffect } from "react";

const SPEC_ROWS = [
  ["CPU", "cpu"],
  ["GPU", "gpu"],
  ["RAM", "ram"],
  ["Storage", "storage"],
  ["Display", "display"],
  ["OS", "os"],
  ["Weight", "weight"],
  ["Battery", "battery"],
];

// Fallback for products without facet data (or stale cached products
// predating the specifications field): the title-parsed fields.
const FALLBACK_ROWS = [
  ["Category", "cat"],
  ["Processor", "proc"],
  ["RAM", "ram"],
  ["Storage", "stor"],
  ["Display", "disp"],
];

export default function ProductDetail({ product, selectedBundle, onClose }) {
  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const specifications = product.specifications ?? {};
  const rows =
    Object.keys(specifications).length > 0
      ? SPEC_ROWS.filter(([, key]) => specifications[key]).map(([label, key]) => [label, specifications[key]])
      : FALLBACK_ROWS.map(([label, key]) => [label, product[key]]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-4"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" onClick={onClose} aria-label="Close" className="float-right text-base text-slate-500 hover:text-slate-900">
          ×
        </button>

        {product.imageUrl && (
          <img src={product.imageUrl} alt={product.name} className="mb-3 h-48 w-full object-contain" />
        )}

        <h3 className="mb-1 text-sm font-medium text-slate-900">{product.name}</h3>
        <p className="mb-3 text-xs text-slate-500">{product.retailer}</p>

        <p className="mb-1 text-[10px] font-medium uppercase tracking-widest text-slate-400">Specifications</p>
        <table className="w-full table-fixed border-collapse text-xs">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-b border-slate-200">
                <td className="w-[42%] py-1.5 text-slate-500">{label}</td>
                <td className="py-1.5 font-medium text-slate-900">{value}</td>
              </tr>
            ))}
            <tr className="border-b border-slate-200">
              <td className="w-[42%] py-1.5 text-slate-500">Starting price</td>
              <td className="py-1.5 font-medium text-slate-900">{money(product.price)}</td>
            </tr>
          </tbody>
        </table>

        {product.url && (
          <a
            href={product.url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block rounded-lg bg-blue-50 px-3 py-2 text-[11px] text-blue-700 hover:bg-blue-100"
          >
            View on {product.retailer ?? "JB Hi-Fi"} ↗
          </a>
        )}

        {selectedBundle && (
          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-100 px-3.5 py-2.5">
            <span className="text-xs text-slate-500">Device + {selectedBundle.name}</span>
            <strong className="text-base font-medium text-slate-900">
              {money(product.price)} + {money(selectedBundle.price)}/{selectedBundle.period}
            </strong>
          </div>
        )}
      </section>
    </div>
  );
}
