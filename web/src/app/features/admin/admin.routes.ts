import type { Routes } from '@angular/router';
import { AdminShellComponent } from './components/admin-shell.component';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShellComponent,
    children: [
      { path: '', title: 'Painel · Arquibancada', loadComponent: () => import('./pages/admin-home.page').then((m) => m.AdminHomePage) },
      { path: 'pedidos', title: 'Pedidos · Painel', loadComponent: () => import('./pages/orders-admin.page').then((m) => m.OrdersAdminPage) },
      { path: 'pedidos/:id', title: 'Pedido · Painel', loadComponent: () => import('./pages/order-admin.page').then((m) => m.OrderAdminPage) },
      { path: 'produtos', title: 'Produtos · Painel', loadComponent: () => import('./pages/products-admin.page').then((m) => m.ProductsAdminPage) },
      { path: 'produtos/novo', title: 'Novo produto · Painel', loadComponent: () => import('./pages/product-form.page').then((m) => m.ProductFormPage) },
      { path: 'produtos/:id', title: 'Editar produto · Painel', loadComponent: () => import('./pages/product-form.page').then((m) => m.ProductFormPage) },
      { path: 'cupons', title: 'Cupons · Painel', loadComponent: () => import('./pages/coupons-admin.page').then((m) => m.CouponsAdminPage) },
      { path: 'usuarios', title: 'Usuários · Painel', loadComponent: () => import('./pages/users-admin.page').then((m) => m.UsersAdminPage) },
      { path: 'auditoria', title: 'Auditoria · Painel', loadComponent: () => import('./pages/audit-admin.page').then((m) => m.AuditAdminPage) },
    ],
  },
];
