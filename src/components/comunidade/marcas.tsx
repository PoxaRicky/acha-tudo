import type { ReactNode } from "react";

const marca = (fundo: string, desenho: ReactNode) => (
  <svg viewBox="0 0 48 48" className="marca" aria-hidden>
    <rect width="48" height="48" rx="14" fill={fundo} />
    {desenho}
  </svg>
);

/** As redes de quem fez. */
export const MARCAS = {
  x: marca("#0f0f0f", <path transform="translate(12.5 12.5) scale(.96)" fill="#fff" d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.59-6.64 7.59H.47l8.6-9.83L0 1.15h7.59l5.25 6.94ZM17.61 20.65h2.04L6.49 3.24H4.3Z" />),
  youtube: marca(
    "#ff2d2d",
    <>
      <rect x="10" y="14" width="28" height="20" rx="6.5" fill="#fff" />
      <path d="m21 19 9 5-9 5Z" fill="#ff2d2d" />
    </>
  ),
  instagram: marca(
    "#d62f75",
    <g fill="none" stroke="#fff" strokeWidth="3">
      <rect x="12" y="12" width="24" height="24" rx="7.5" />
      <circle cx="24" cy="24" r="5.6" />
      <circle cx="31" cy="17" r="1" fill="#fff" strokeWidth="1.6" />
    </g>
  ),
  cafe: marca(
    "#8a5530",
    <g fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 21h18v8a6 6 0 0 1-6 6h-6a6 6 0 0 1-6-6ZM31 23h2.5a3.5 3.5 0 0 1 0 7H31" />
      <path d="M19 12v4M25 12v4" />
    </g>
  ),
};
