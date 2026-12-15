import { Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

@Component({
  selector: 'app-reply-form',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <form class="card stack" (submit)="$event.preventDefault(); send()">
      <div><h2>Your claims officer has a question</h2><p class="question">{{ question() }}</p></div>
      <mat-form-field>
        <mat-label>Your answer</mat-label>
        <textarea matInput rows="4" maxlength="4000" [formControl]="answer"></textarea>
        <mat-error>Please write an answer.</mat-error>
      </mat-form-field>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div><button mat-flat-button class="big" [disabled]="busy()">Send answer</button></div>
    </form>
  `,
  styles: `
    form { border: 2px solid var(--signal); box-shadow: 0 0 0 5px var(--signal-soft); }
    .question { margin-top: 8px; font-size: 1.1rem; }
  `,
})
export class ReplyForm {
  readonly question = input.required<string>();
  readonly busy = input(false);
  readonly error = input('');
  readonly reply = output<string>();
  protected readonly answer = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] });

  protected send() {
    if (this.answer.invalid) return this.answer.markAsTouched();
    this.reply.emit(this.answer.value);
  }
}
