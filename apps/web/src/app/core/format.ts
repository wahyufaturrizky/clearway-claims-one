import { HttpErrorResponse } from '@angular/common/http';
import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: number | string | null, currency: string): string {
    if (value === null) return '–';
    const amount = Number(value);
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  }
}

@Pipe({ name: 'day' })
export class DayPipe implements PipeTransform {
  transform(value: string | Date): string {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
  }
}

@Pipe({ name: 'ago' })
export class AgoPipe implements PipeTransform {
  transform(value: string): string {
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
    const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    if (minutes < 1) return 'just now';
    if (minutes < 60) return format.format(-minutes, 'minute');
    if (minutes < 1440) return format.format(-Math.round(minutes / 60), 'hour');
    return format.format(-Math.round(minutes / 1440), 'day');
  }
}

export function daysSince(value: string): number {
  return Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
}

/** The API explains every refusal in `detail`, so show that when there is one. */
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0 || error.status >= 500) return 'The service is not responding. Please try again.';
    const fields = error.error?.errors as Record<string, string> | undefined;
    if (fields) return Object.entries(fields).map(([name, text]) => `${name}: ${text}`).join('. ');
    if (error.error?.detail) return error.error.detail;
  }
  return 'Something went wrong. Please try again.';
}
