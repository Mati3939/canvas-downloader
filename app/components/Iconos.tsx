// Iconos de linea al estilo de SF Symbols, dibujados a mano en SVG.

type Props = { className?: string };

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function IconoInicio({ className = "h-6 w-6" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9v10.5h4.5v-6h4v6h4.5V9" />
    </svg>
  );
}

export function IconoHorario({ className = "h-6 w-6" }: Props) {
  return (
    <svg {...base} className={className}>
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

export function IconoOnda({ className = "h-6 w-6" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />
    </svg>
  );
}

export function IconoAjustes({ className = "h-6 w-6" }: Props) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  );
}

export function IconoMicrofono({ className = "h-6 w-6" }: Props) {
  return (
    <svg {...base} className={className}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}

export function IconoChevron({ className = "h-4 w-4" }: Props) {
  return (
    <svg {...base} strokeWidth={2.2} className={className}>
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}

export function IconoAtras({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} strokeWidth={2.2} className={className}>
      <path d="m15 5-7 7 7 7" />
    </svg>
  );
}

export function IconoCheck({ className = "h-4 w-4" }: Props) {
  return (
    <svg {...base} strokeWidth={2.4} className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function IconoNube({ className = "h-4 w-4" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M7 18.5h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 18.5Z" />
      <path d="M12 16v-5M9.8 13 12 10.8 14.2 13" />
    </svg>
  );
}

export function IconoAlerta({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4M12 17h.01" />
    </svg>
  );
}

export function IconoCopiar({ className = "h-4 w-4" }: Props) {
  return (
    <svg {...base} className={className}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6.5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

export function IconoRefrescar({ className = "h-4 w-4" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M20 11a8 8 0 0 0-14.4-4.6L4 8M4 4v4h4M4 13a8 8 0 0 0 14.4 4.6L20 16M20 20v-4h-4" />
    </svg>
  );
}

export function IconoBuscar({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} strokeWidth={2} className={className}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </svg>
  );
}

export function IconoReproducir({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} fill="currentColor" className={className}>
      <path d="M7.5 5v14l11.5-7Z" />
    </svg>
  );
}

export function IconoPausa({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} strokeWidth={4} className={className}>
      <path d="M8.5 6v12M15.5 6v12" />
    </svg>
  );
}

/** Flecha circular con el 15 adentro. `adelante` la voltea. */
export function IconoSaltar15({ className = "h-6 w-6", adelante = false }: Props & { adelante?: boolean }) {
  return (
    <svg {...base} className={className}>
      <g transform={adelante ? "matrix(-1 0 0 1 24 0)" : undefined}>
        <path d="M4.5 12a7.5 7.5 0 1 0 2.6-5.7" />
        <path d="M7.6 2.8 6.8 6.6l3.8.7" />
      </g>
      <text x="12" y="14.8" textAnchor="middle" fontSize="7.2" fontWeight="700" fill="currentColor" stroke="none">
        15
      </text>
    </svg>
  );
}

export function IconoDestello({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3.5c.6 4.6 3 7.4 8.5 8.5-5.5 1.1-7.9 3.9-8.5 8.5-.6-4.6-3-7.4-8.5-8.5 5.5-1.1 7.9-3.9 8.5-8.5Z" />
    </svg>
  );
}

export function IconoGuia({ className = "h-5 w-5" }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2Zm0 0V20" />
    </svg>
  );
}
