export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, message, details);
export const unauthorized = (message = 'Faça login para continuar.') => new HttpError(401, message);
export const forbidden = (message = 'Acesso negado.') => new HttpError(403, message);
/** Recurso de outra pessoa responde 404, igual a um que não existe: não confirma que o id é válido. */
export const notFound = (what = 'Recurso') => new HttpError(404, `${what} não encontrado.`);
export const conflict = (message: string) => new HttpError(409, message);
export const tooMany = (message = 'Muitas tentativas. Aguarde alguns minutos.') => new HttpError(429, message);
