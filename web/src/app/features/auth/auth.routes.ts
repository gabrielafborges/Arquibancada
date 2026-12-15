import type { Routes } from '@angular/router';
import { guestGuard } from '@core/auth/auth.guards';

export const AUTH_ROUTES: Routes = [
  { path: 'entrar', title: 'Entrar · Arquibancada', data: { backButton: false }, canMatch: [guestGuard], loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage) },
  { path: 'cadastro', title: 'Criar conta · Arquibancada', data: { backButton: false }, canMatch: [guestGuard], loadComponent: () => import('./pages/register.page').then((m) => m.RegisterPage) },
  { path: 'confirmar-email', title: 'Confirmar e-mail · Arquibancada', data: { backButton: false }, loadComponent: () => import('./pages/verify-email.page').then((m) => m.VerifyEmailPage) },
  { path: 'esqueci-a-senha', title: 'Esqueci a senha · Arquibancada', data: { backButton: false }, loadComponent: () => import('./pages/forgot-password.page').then((m) => m.ForgotPasswordPage) },
  { path: 'redefinir-senha', title: 'Nova senha · Arquibancada', data: { backButton: false }, loadComponent: () => import('./pages/reset-password.page').then((m) => m.ResetPasswordPage) },
];
