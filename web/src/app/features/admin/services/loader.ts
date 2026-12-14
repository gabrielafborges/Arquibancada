import { signal } from '@angular/core';
import { apiMessage } from '@core/http/api-error';
import { firstValueFrom, type Observable } from 'rxjs';

/**
 * Estado de uma lista carregada da API: carregando, erro (com "tentar de novo") ou pronta.
 * Toda tela do painel trata os três casos, e "pronta" ainda pode estar vazia.
 */
export function loader<T>(source: () => Observable<T>) {
  const state = signal<'loading' | 'ok' | 'error'>('loading');
  const data = signal<T | null>(null);
  const error = signal('');
  let request = 0;

  async function load(silent = false): Promise<void> {
    const id = ++request;
    if (!silent) state.set('loading');
    try {
      const value = await firstValueFrom(source());
      if (id !== request) return;
      data.set(value);
      state.set('ok');
    } catch (e) {
      if (id !== request) return;
      error.set(apiMessage(e, 'Não deu para carregar.'));
      state.set('error');
    }
  }

  return { state, data, error, load };
}
