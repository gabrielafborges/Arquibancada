import { Pipe, type PipeTransform } from '@angular/core';

const relative = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const short = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

/** "há 3 horas", "ontem", "12 de dez." */
@Pipe({ name: 'timeAgo' })
export class TimeAgoPipe implements PipeTransform {
  transform(iso: string | null | undefined): string {
    const t = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(t)) return '';
    const seconds = (t - Date.now()) / 1000;
    const abs = Math.abs(seconds);
    if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
    if (abs < 86_400) return relative.format(Math.round(seconds / 3600), 'hour');
    if (abs < 7 * 86_400) return relative.format(Math.round(seconds / 86_400), 'day');
    return short.format(t);
  }
}
