import { HttpErrorResponse } from '@angular/common/http';

export interface FieldIssue {
  field: string | null;
  message: string;
}

/** Converte o erro da API em uma mensagem curta em pt-BR para mostrar na tela. */
export function apiMessage(error: unknown, fallback = 'Algo deu errado. Tente de novo.'): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Sem conexão com o servidor. Confira sua internet.';
    const body = error.error as { error?: string; details?: FieldIssue[] } | null;
    const first = Array.isArray(body?.details) ? body.details[0]?.message : undefined;
    return first ?? body?.error ?? fallback;
  }
  return fallback;
}

export function apiCode(error: unknown): string | undefined {
  if (error instanceof HttpErrorResponse) return (error.error as { details?: { code?: string } })?.details?.code;
  return undefined;
}
