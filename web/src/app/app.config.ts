import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import localePt from '@angular/common/locales/pt';
import { inject, LOCALE_ID, provideAppInitializer, provideZoneChangeDetection, type ApplicationConfig } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { sessionExpiredInterceptor } from '@core/http/session-expired.interceptor';
import { routes } from './app.routes';

registerLocaleData(localePt);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'top' }),
      // O roteador guarda no histórico a posição de cada página (usado pelo botão Voltar).
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    // O Angular lê o cookie XSRF-TOKEN e manda o valor no cabeçalho X-XSRF-TOKEN em todo POST/PATCH/DELETE.
    provideHttpClient(
      withFetch(),
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
      withInterceptors([sessionExpiredInterceptor]),
    ),
    provideAppInitializer(() => {
      void inject(AuthService).refresh();
    }),
    { provide: LOCALE_ID, useValue: 'pt-BR' },
  ],
};
