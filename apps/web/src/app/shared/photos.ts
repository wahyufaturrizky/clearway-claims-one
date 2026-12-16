import { httpResource } from '@angular/common/http';
import { Component, DestroyRef, effect, inject, input, model, signal } from '@angular/core';
import { Photo } from '../core/models';
import { Icon } from './icon';

export const MAX_PHOTOS = 6;
const LONGEST_SIDE = 1600;

/** Shrinks a photo before upload. Redrawing it also removes hidden data, such as where it was taken. */
export async function shrink(file: File): Promise<File> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('This photo could not be read.');
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/** Choose or drop photos. They are prepared here and sent by whoever uses this component. */
@Component({
  selector: 'app-photo-picker',
  imports: [Icon],
  template: `
    @if (files().length < room()) {
      <label class="drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="drop($event)">
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple (change)="pick($event)" />
        <app-icon name="camera" [size]="30" />
        <span><strong>Add photos</strong><small>JPEG, PNG or WebP, up to {{ room() }}</small></span>
      </label>
    }
    @if (files().length) {
      <ul>
        @for (file of files(); track file) {
          <li><img [src]="preview(file)" [alt]="file.name" /><button type="button" (click)="remove(file)" [attr.aria-label]="'Remove ' + file.name"><app-icon name="close" [size]="14" /></button></li>
        }
      </ul>
    }
    @if (problem()) { <p class="error" role="alert">{{ problem() }}</p> }
  `,
  styles: `
    :host { display: grid; gap: 14px; }
    .drop { position: relative; display: flex; align-items: center; gap: 16px; padding: 20px; border: 2px dashed #9fb0b5; border-radius: 14px; color: var(--petrol); cursor: pointer; transition: border-color 0.15s, background 0.15s; }
    .drop:hover, .drop.over { border-color: var(--petrol); background: var(--petrol-soft); }
    .drop:has(:focus-visible) { outline: 3px solid var(--signal); outline-offset: 2px; }
    .drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .drop span { display: grid; color: var(--ink); }
    .drop small { color: var(--muted); font-size: 0.88rem; }
    ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 10px; }
    li { position: relative; animation: arrive 0.25s ease-out backwards; }
    img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; }
    li button { position: absolute; top: 5px; right: 5px; display: grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: 50%; background: var(--road); color: #fff; cursor: pointer; }
  `,
})
export class PhotoPicker {
  readonly files = model<File[]>([]);
  readonly room = input(MAX_PHOTOS);
  protected readonly over = signal(false);
  protected readonly problem = signal('');
  private readonly previews = new Map<File, string>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.previews.forEach((url) => URL.revokeObjectURL(url)));
  }

  protected preview(file: File): string {
    let url = this.previews.get(file);
    if (!url) this.previews.set(file, (url = URL.createObjectURL(file)));
    return url;
  }

  protected pick(event: Event) {
    const input = event.target as HTMLInputElement;
    void this.add([...(input.files ?? [])]);
    input.value = '';
  }

  protected drop(event: DragEvent) {
    event.preventDefault();
    this.over.set(false);
    void this.add([...(event.dataTransfer?.files ?? [])]);
  }

  protected remove(file: File) {
    this.release(file);
    this.files.update((all) => all.filter((f) => f !== file));
  }

  private release(file: File) {
    const url = this.previews.get(file);
    if (url) URL.revokeObjectURL(url);
    this.previews.delete(file);
  }

  private async add(chosen: File[]) {
    this.problem.set('');
    const free = this.room() - this.files().length;
    if (chosen.length > free) this.problem.set(`Only ${this.room()} photos fit on this claim.`);
    for (const file of chosen.slice(0, free)) {
      try {
        const small = await shrink(file);
        this.files.update((all) => [...all, small]);
      } catch {
        this.problem.set(`${file.name} is not a photo we can read. Use JPEG, PNG or WebP.`);
      }
    }
  }
}

/** Photos need the sign-in token, which a plain image address cannot carry, so they are fetched first. */
@Component({
  selector: 'app-photo',
  template: `@if (url(); as src) { <a [href]="src" target="_blank"><img [src]="src" [alt]="photo().fileName" /></a> } @else { <span class="wait"></span> }`,
  styles: `
    :host { display: block; aspect-ratio: 4 / 3; border-radius: 12px; overflow: hidden; background: var(--canvas); }
    img { display: block; width: 100%; height: 100%; object-fit: cover; transition: transform 0.25s; animation: arrive 0.3s ease-out; }
    a:hover img { transform: scale(1.04); }
    a { display: block; height: 100%; }
  `,
})
export class PhotoView {
  readonly claimId = input.required<string>();
  readonly photo = input.required<Photo>();
  private readonly content = httpResource.blob(() => `/api/claims/${this.claimId()}/photos/${this.photo().id}`);
  protected readonly url = signal('');

  constructor() {
    effect((onCleanup) => {
      if (!this.content.hasValue()) return;
      const url = URL.createObjectURL(this.content.value());
      this.url.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }
}
