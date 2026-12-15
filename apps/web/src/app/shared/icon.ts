import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const PATHS = {
  car: 'M5 16.5H3V12l3-1 2.2-4h7L18 11l3 1v4.5h-2M9 16.5h6M6 11h12M7 14.5a2 2 0 100 4 2 2 0 000-4zM17 14.5a2 2 0 100 4 2 2 0 000-4z',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  check: 'M5 12l5 5 9-10',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
  message: 'M4 5h16v11H10l-4 4v-4H4z',
  alert: 'M12 4L2.5 20h19zM12 10v4M12 17v.5',
  logout: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  close: 'M6 6l12 12M18 6L6 18',
} as const;

export type IconName = keyof typeof PATHS;

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `<svg viewBox="0 0 24 24" [attr.width]="size()" [attr.height]="size()"><path [attr.d]="path()" /></svg>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    path { fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  protected readonly path = computed(() => PATHS[this.name()]);
}
