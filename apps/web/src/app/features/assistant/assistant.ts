import { HttpClient, httpResource } from '@angular/common/http';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { errorMessage } from '../../core/format';
import { AssistantAnswer } from '../../core/models';
import { Icon } from '../../shared/icon';
import { AssistantContext } from './assistant-context';

interface Turn {
  question: string;
  answer?: AssistantAnswer;
  error?: string;
}

/** Answers from the guides and from claims the person may already see. It shows where every answer came from. */
@Component({
  selector: 'app-assistant',
  imports: [Icon],
  host: { '(keydown.escape)': 'close()' },
  template: `
    @if (isOpen()) {
      <section role="dialog" aria-labelledby="assistant-title">
        <header>
          <span class="mark"><app-icon name="spark" [size]="18" /></span>
          <div><h2 id="assistant-title">Ask Clearway</h2><p>{{ about() }}</p></div>
          <button type="button" class="plain" (click)="close()" aria-label="Close assistant"><app-icon name="close" /></button>
        </header>
        <div class="talk" #talk aria-live="polite">
          @if (!turns().length) { <p class="hello">Ask how claims work, or about the claims you can see. I can look things up but never change a claim.</p> }
          @for (turn of turns(); track $index) {
            <p class="question">{{ turn.question }}</p>
            @if (turn.answer; as a) {
              <div class="answer">
                <p>{{ a.text }}</p>
                @if (a.lookedUp.length) { <p class="from"><app-icon name="search" [size]="13" />Looked up: {{ a.lookedUp.join(', ') }}</p> }
                @if (a.sources.length) {
                  <details>
                    <summary>{{ a.outcome === 'MODEL' ? 'Guide sections it was given' : 'From the guide' }} ({{ a.sources.length }})</summary>
                    @for (source of a.sources; track source.section) { <blockquote><strong>{{ source.guide }}: {{ source.section }}</strong>{{ source.text }}</blockquote> }
                  </details>
                }
              </div>
            } @else if (turn.error) { <p class="answer error">{{ turn.error }}</p> }
            @else { <p class="answer wait" aria-label="Looking that up"><i></i><i></i><i></i></p> }
          }
        </div>
        @if (!busy()) {
          <div class="chips">@for (chip of chips(); track chip) { <button type="button" (click)="ask(chip)">{{ chip }}</button> }</div>
        }
        <form (submit)="$event.preventDefault(); ask(box.value); box.value = ''">
          <input #box maxlength="500" placeholder="Type a question" aria-label="Your question" autocomplete="off" />
          <button [disabled]="busy()" aria-label="Send"><app-icon name="arrow" /></button>
        </form>
      </section>
    }
    <button type="button" class="open" #opener [class.away]="isOpen()" (click)="open()" aria-haspopup="dialog" [attr.aria-expanded]="isOpen()"><app-icon name="spark" /><span>Ask Clearway</span></button>
  `,
  styles: `
    :host { position: fixed; right: 24px; bottom: 24px; z-index: 20; }
    .open { display: flex; align-items: center; gap: 10px; height: 54px; padding: 0 22px 0 18px; border: 0; border-radius: 99px; background: var(--road); color: #fff; font: 650 1rem 'Figtree Variable'; box-shadow: 0 8px 24px #07273040; cursor: pointer; transition: transform 0.2s, background 0.2s; }
    .open app-icon, .mark { color: var(--signal); }
    .open:hover { background: var(--petrol); transform: translateY(-2px); }
    .open.away { visibility: hidden; }
    section { position: absolute; right: 0; bottom: 0; display: flex; flex-direction: column; width: 400px; height: min(620px, calc(100dvh - 110px)); border-radius: 20px; background: #fff; box-shadow: 0 20px 60px #07273052; overflow: hidden; transform-origin: bottom right; animation: unfold 0.22s cubic-bezier(0.2, 0.9, 0.3, 1); }
    @keyframes unfold { from { opacity: 0; transform: scale(0.85) translateY(16px); } }
    header { display: flex; align-items: center; gap: 12px; padding: 16px 14px 16px 18px; background: var(--road); color: #fff; }
    header div { flex: 1; }
    header h2 { font-size: 1.1rem; }
    header p { color: #b9d0d5; font-size: 0.82rem; }
    .mark { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #ffffff14; }
    .plain { display: grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 50%; background: none; color: #fff; cursor: pointer; }
    .plain:hover { background: #ffffff1f; }
    .talk { flex: 1; display: flex; flex-direction: column; gap: 12px; padding: 18px; overflow-y: auto; overscroll-behavior: contain; }
    .hello { color: var(--muted); }
    .question { align-self: end; max-width: 85%; padding: 10px 14px; border-radius: 16px 16px 4px; background: var(--petrol); color: #fff; overflow-wrap: anywhere; }
    .answer { align-self: start; display: grid; gap: 10px; max-width: 92%; padding: 12px 14px; border-radius: 16px 16px 16px 4px; background: var(--canvas); overflow-wrap: anywhere; animation: arrive 0.25s ease-out; }
    .answer > p:first-child { white-space: pre-line; }
    .from { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 0.82rem; }
    details { font-size: 0.85rem; }
    summary { color: var(--petrol); font-weight: 600; cursor: pointer; }
    blockquote { margin: 10px 0 0; padding-left: 12px; border-left: 3px solid var(--signal); color: var(--muted); }
    blockquote strong { display: block; color: var(--ink); }
    .wait { display: flex; gap: 5px; padding: 16px; }
    .wait i { width: 7px; height: 7px; border-radius: 50%; background: var(--petrol); animation: blink 1.2s infinite; }
    .wait i:nth-child(2) { animation-delay: 0.2s; } .wait i:nth-child(3) { animation-delay: 0.4s; }
    @keyframes blink { 50% { opacity: 0.2; } }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 18px 12px; }
    .chips button { padding: 8px 13px; border: 1px solid #b9c8cc; border-radius: 99px; background: #fff; color: var(--petrol); font: 600 0.87rem 'Figtree Variable'; text-align: left; cursor: pointer; }
    .chips button:hover { border-color: var(--petrol); background: var(--petrol-soft); }
    form { display: flex; gap: 8px; padding: 12px; border-top: 1px solid var(--line); }
    form input { flex: 1; min-width: 0; height: 44px; padding: 0 16px; border: 1px solid #9fb0b5; border-radius: 99px; background: #fff; color: var(--ink); font: inherit; }
    form button { display: grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 50%; background: var(--signal); color: var(--road-deep); cursor: pointer; }
    form button:disabled { opacity: 0.5; cursor: default; }
    @media (max-width: 640px) {
      :host { right: 16px; bottom: 16px; }
      .open { width: 56px; height: 56px; padding: 0; justify-content: center; } .open span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      section { position: fixed; inset: 0; width: auto; height: auto; border-radius: 0; }
    }
  `,
})
export class Assistant {
  private readonly http = inject(HttpClient);
  private readonly context = inject(AssistantContext);
  private readonly talk = viewChild<ElementRef<HTMLElement>>('talk');
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly opener = viewChild.required<ElementRef<HTMLButtonElement>>('opener');
  protected readonly isOpen = signal(false);
  protected readonly turns = signal<Turn[]>([]);
  protected readonly busy = computed(() => this.turns().some((t) => !t.answer && !t.error));
  private readonly status = httpResource<{ model: string | null; suggestions: string[] }>(() => (this.isOpen() ? '/api/assistant' : undefined));
  protected readonly about = computed(() => {
    if (!this.status.hasValue()) return 'Guides and claims';
    const { model } = this.status.value();
    return model ? `AI answers by ${model}` : 'Searches guides and claims, no AI model connected';
  });
  protected readonly chips = computed(() => {
    const claim = this.context.claim();
    const asked = this.turns().map((t) => t.question);
    return [...(claim ? [`Sum up claim ${claim}`] : []), ...(this.status.hasValue() ? this.status.value().suggestions : [])]
      .filter((chip) => !asked.includes(chip)).slice(0, 2);
  });

  protected open() {
    this.isOpen.set(true);
    setTimeout(() => this.box()?.nativeElement.focus());
  }

  protected close() {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    setTimeout(() => this.opener().nativeElement.focus());
  }

  protected ask(text: string) {
    const question = text.trim();
    if (!question || this.busy()) return;
    const earlier = this.turns().filter((t) => t.answer).slice(-3).map((t) => ({ question: t.question, answer: t.answer!.text }));
    this.turns.update((all) => [...all, { question }]);
    this.scroll();
    this.http.post<AssistantAnswer>('/api/assistant', { question, earlier }).subscribe({
      next: (answer) => this.finish({ question, answer }),
      error: (e) => this.finish({ question, error: errorMessage(e) }),
    });
  }

  private finish(turn: Turn) {
    this.turns.update((all) => [...all.slice(0, -1), turn]);
    this.scroll();
  }

  private scroll() {
    setTimeout(() => this.talk()?.nativeElement.scrollTo({ top: 1e6, behavior: 'smooth' }));
  }
}
