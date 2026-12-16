import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/format';

/** Where the company's sign-in page sends people back to. */
@Component({
  selector: 'app-login-callback',
  imports: [RouterLink, MatButtonModule],
  template: `
    <div class="page"><div class="card empty">
      @if (error()) {
        <h1>You are not signed in</h1><p role="alert">{{ error() }}</p>
        <a mat-flat-button class="big" routerLink="/login">Back to sign in</a>
      } @else { <h1>Signing you in…</h1> }
    </div></div>
  `,
})
export class LoginCallback {
  protected readonly error = signal('');

  constructor() {
    const auth = inject(Auth);
    const router = inject(Router);
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    auth.finishCompanySignIn(query.get('code'), query.get('state')).subscribe({
      next: () => router.navigateByUrl(auth.home(), { replaceUrl: true }),
      error: (e) => this.error.set(e instanceof HttpErrorResponse ? errorMessage(e) : e.message),
    });
  }
}
