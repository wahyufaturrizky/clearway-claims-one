import { Injectable, signal } from '@angular/core';

/** The claim on screen, so the assistant can offer to explain it. */
@Injectable({ providedIn: 'root' })
export class AssistantContext {
  readonly claim = signal<string | null>(null);
}
