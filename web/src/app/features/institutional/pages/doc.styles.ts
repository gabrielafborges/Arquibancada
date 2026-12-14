/** Estilo comum das páginas de texto (sobre, termos, privacidade). */
export const DOC_STYLES = `
  .doc { max-width: 760px; }
  .doc h2 { margin: var(--space-7) 0 var(--space-3); font-size: 22px; font-weight: 800; }
  .doc p, .doc li { color: var(--text-2); font-size: 17px; line-height: 1.7; }
  .doc ul { padding-left: 1.2em; }
  .doc strong { color: var(--text); }
  .updated { font-size: 14px; color: var(--text-3); }
  .contact { display: grid; gap: var(--space-3); margin-top: var(--space-4); padding: var(--space-5); border-radius: var(--radius-lg); background: var(--surface); }
  .contact p { margin: 0; }
  .contact strong { margin-right: 6px; }
`;
