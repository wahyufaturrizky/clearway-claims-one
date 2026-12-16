import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/format';
import { Credit } from '../../shared/credit';
import { Icon } from '../../shared/icon';
import { DriveScene } from '../../shared/scenes/drive-scene';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule, Credit, Icon, DriveScene],
  template: `
    <section class="road">
      <div class="brand"><img src="favicon.svg" alt="" width="34" height="34" />Clearway</div>
      <svg viewBox="0 0 600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path class="verge" d="M500 980 C540 800 600 660 470 520 S120 400 300 120" />
        <path class="tarmac" d="M500 980 C540 800 600 660 470 520 S120 400 300 120" />
        <path class="lane" d="M500 980 C540 800 600 660 470 520 S120 400 300 120" />
      </svg>
      <!-- The drawing above stays in place while 3D loads, or where WebGL is missing. -->
      @defer (on idle) { <app-drive-scene [pace]="pace()" /> }
      <div class="pitch">
        <h1>Always know where your claim stands.</h1>
        <p>Report motor or property damage, answer questions and get your decision in one place.</p>
      </div>
    </section>
    <section class="entry">
      <form [formGroup]="form" (ngSubmit)="signIn()" (focusin)="eager.set(true)" (focusout)="eager.set(false)">
        <h2>Sign in</h2>
        <mat-form-field><mat-label>Email</mat-label><input matInput type="email" formControlName="email" autocomplete="username" /></mat-form-field>
        <mat-form-field><mat-label>Password</mat-label><input matInput type="password" formControlName="password" autocomplete="current-password" /></mat-form-field>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <button mat-flat-button class="big" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
        @if (company(); as c) {
          @if (c.enabled) { <button mat-stroked-button type="button" class="big" (click)="auth.goToCompany(c)"><app-icon name="key" [size]="18" /> Sign in with {{ c.name }}</button> }
        }
      </form>
      <div class="demo">
        <h3>Explore with a demo account</h3>
        @for (person of people; track person.email) {
          <button type="button" [disabled]="busy()" (click)="signInAs(person.email)"
                  (pointerenter)="eager.set(true)" (pointerleave)="eager.set(false)" (focus)="eager.set(true)" (blur)="eager.set(false)">
            <span class="face">{{ person.name[0] }}</span>
            <span><strong>{{ person.name }}</strong><small>{{ person.does }}</small></span>
            <app-icon name="arrow" />
          </button>
        }
      </div>
      <footer><app-credit /></footer>
    </section>
  `,
  styles: `
    :host { display: grid; grid-template-columns: 1.15fr 1fr; min-height: 100dvh; background: var(--surface); }
    .road { position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; padding: 40px 48px 56px; background: linear-gradient(170deg, #11505f, var(--road-deep)); color: #fff; }
    .road svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .road path { fill: none; }
    .verge { stroke: #ffffff12; stroke-width: 178; }
    .tarmac { stroke: #06212a; stroke-width: 140; }
    .lane { stroke: var(--signal); stroke-width: 9; stroke-dasharray: 46 34; stroke-linecap: round; animation: drive 2.6s linear infinite; }
    @keyframes drive { to { stroke-dashoffset: -80; } }
    .brand { position: relative; display: flex; align-items: center; gap: 12px; font: 700 1.5rem var(--display); letter-spacing: -0.02em; }
    .brand img { border-radius: 9px; box-shadow: 0 0 0 1px #ffffff40; }
    .road::after { content: ''; position: absolute; inset: 45% 0 0; background: linear-gradient(transparent, #06212ad9 75%); pointer-events: none; }
    .brand, .pitch { z-index: 1; pointer-events: none; }
    .pitch { position: relative; max-width: 30rem; }
    .pitch h1 { font-size: clamp(2.4rem, 1.4rem + 3.4vw, 4.2rem); font-weight: 750; line-height: 1; letter-spacing: -0.035em; text-shadow: 0 2px 24px #06212a; }
    .pitch p { margin-top: 18px; font-size: 1.1rem; color: #d5e6e9; text-shadow: 0 1px 12px #06212a; }
    .entry { display: grid; align-content: center; gap: 36px; width: min(100%, 460px); margin: 0 auto; padding: 40px 28px; }
    footer { text-align: right; }
    form, .demo { display: grid; gap: 14px; }
    form h2 { font-size: 1.9rem; margin-bottom: 6px; }
    .demo { gap: 10px; padding-top: 28px; border-top: 1px solid var(--line); }
    .demo h3 { margin-bottom: 4px; }
    .demo button { display: flex; align-items: center; gap: 14px; padding: 12px 16px; border: 1px solid var(--line); border-radius: 14px; background: #fff; color: var(--petrol); font: inherit; text-align: left; cursor: pointer; transition: border-color 0.15s, background 0.15s; }
    .demo button:hover { border-color: var(--petrol); background: var(--petrol-soft); }
    .demo app-icon { transition: transform 0.2s; }
    .demo button:hover app-icon { transform: translateX(5px); }
    .demo button > span:nth-child(2) { flex: 1; display: grid; line-height: 1.35; color: var(--ink); }
    .demo small { color: var(--muted); font-size: 0.88rem; }
    .face { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--road); color: var(--signal); font: 700 1.05rem var(--display); }
    @media (max-width: 860px) { :host { grid-template-columns: 1fr; } .road { min-height: 330px; padding: 24px 24px 32px; } .entry { padding: 32px 20px; } }
  `,
})
export class Login {
  protected readonly auth = inject(Auth);
  protected readonly company = toSignal(this.auth.companySignIn().pipe(catchError(() => of(null))), { initialValue: null });
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected readonly eager = signal(false);
  protected readonly pace = computed(() => (this.busy() ? 6 : this.eager() ? 2.2 : 1));
  protected readonly error = signal('');
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', Validators.required],
    password: ['', Validators.required],
  });
  /** Matches the accounts in the backend's demo data. Remove together with that data. */
  protected readonly people = [
    { name: 'Daniel Wong', does: 'Claimant: report and follow claims', email: 'daniel.wong@demo.claims.test' },
    { name: 'Mei Tan', does: 'Claims officer, Singapore: assess and decide', email: 'mei.tan@demo.claims.test' },
    { name: 'Grace Lim', does: 'Manager: workload and liability in six markets', email: 'grace.lim@demo.claims.test' },
  ];

  protected signInAs(email: string) {
    this.form.setValue({ email, password: 'demo1234' });
    this.signIn();
  }

  protected signIn() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    this.error.set('');
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: () => this.router.navigateByUrl(this.auth.home()),
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}
