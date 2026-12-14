const MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Todo texto vindo do usuário passa por aqui antes de entrar no HTML de um e-mail. */
export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (c) => MAP[c]!);
