import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-credit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `Built by <a href="https://linkedin.com/in/wahyu-fatur-rizky/" target="_blank" rel="noopener" aria-label="WAHYU FATUR RIZKY on LinkedIn, opens in a new tab">WAHYU FATUR RIZKY</a>`,
  styles: `
    :host { color: var(--muted); font-size: 0.875rem; }
    a { font-weight: 650; text-underline-offset: 3px; }
  `,
})
export class Credit {}
