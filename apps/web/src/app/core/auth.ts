import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { Role, Session } from './models';

const KEY = 'clearway.session';

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(restore());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);

  login(email: string, password: string) {
    return this.http.post<Session>('/api/auth/login', { email, password }).pipe(
      tap((session) => {
        // Session storage ends with the tab, which limits how long a token stays on a shared computer.
        sessionStorage.setItem(KEY, JSON.stringify(session));
        this.session.set(session);
      }),
    );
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
