import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { CompanySignIn, Role, Session } from './models';

const KEY = 'clearway.session';
const PENDING = 'clearway.sign-in';

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(restore());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);

  login(email: string, password: string) {
    return this.http.post<Session>('/api/auth/login', { email, password }).pipe(
      tap((session) => this.start(session)),
    );
  }

  companySignIn() {
    return this.http.get<CompanySignIn>('/api/auth/sso');
  }

  /** Leaves for the company's sign-in page. The verifier stays here, so a stolen code is useless on its own. */
  async goToCompany(provider: CompanySignIn) {
    const pending = { state: random(), nonce: random(), verifier: random() };
    sessionStorage.setItem(PENDING, JSON.stringify(pending));
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
    location.assign(`${provider.authorizationEndpoint}?${new URLSearchParams({
      response_type: 'code', scope: 'openid email profile', client_id: provider.clientId,
      redirect_uri: provider.redirectUri, state: pending.state, nonce: pending.nonce,
      code_challenge: encode(new Uint8Array(hash)), code_challenge_method: 'S256',
    })}`);
  }

  finishCompanySignIn(code: string | null, state: string | null) {
    const pending = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null');
    sessionStorage.removeItem(PENDING);
    // A different state means this browser did not start the sign-in.
    if (!code || !pending || pending.state !== state) return throwError(() => new Error('Company sign-in was not completed.'));
    return this.http.post<Session>('/api/auth/sso', { code, codeVerifier: pending.verifier, nonce: pending.nonce })
      .pipe(tap((session) => this.start(session)));
  }

  private start(session: Session) {
    // Session storage ends with the tab, which limits how long a token stays on a shared computer.
    sessionStorage.setItem(KEY, JSON.stringify(session));
    this.session.set(session);
  }

  logout() {
    sessionStorage.removeItem(KEY);
    this.session.set(null);
    this.router.navigateByUrl('/login');
  }

  home(): string {
    switch (this.user()?.role) {
      case 'CLAIMANT': return '/my-claims';
      case 'OFFICER': return '/staff/queue';
      case 'MANAGER': return '/staff/overview';
      default: return '/login';
    }
  }
}

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

function restore(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null;
    return session && new Date(session.expiresAt) > new Date() ? session : null;
  } catch {
    return null;
  }
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(Auth);
  const token = auth.token();
  if (!token) return next(request);
  return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) auth.logout();
      return throwError(() => error);
    }),
  );
};

/** Keeps people on their own screens. The API is what actually protects the data. */
export const allow = (...roles: Role[]): CanActivateFn => () => {
  const auth = inject(Auth);
  const user = auth.user();
  return user && roles.includes(user.role) ? true : inject(Router).parseUrl(auth.home());
};
