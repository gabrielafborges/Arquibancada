import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import type { Category, Order, OrderStatus, Size } from '@core/store/store.models';

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: Category;
  clubId: string | null;
  clubName: string | null;
  priceCents: number;
  compareAtCents: number | null;
  active: boolean;
  featured: boolean;
  updatedAt: string;
  sizes: { size: Size; stock: number }[];
  totalStock: number;
  origin: 'admin' | 'seed' | 'official';
  /** Foto da loja oficial (caminho na API). */
  image: string | null;
  sourceUrl: string | null;
}

export type ProductInput = Pick<AdminProduct, 'name' | 'description' | 'category' | 'clubId' | 'priceCents' | 'compareAtCents' | 'active' | 'featured' | 'sizes'> & { slug?: string };

export interface AdminCoupon {
  id: string;
  code: string;
  description: string;
  kind: 'percent' | 'fixed' | 'free_shipping';
  value: number;
  minOrderCents: number;
  maxUses: number | null;
  uses: number;
  startsAt: string | null;
  expiresAt: string | null;
  active: boolean;
}

export type CouponInput = Omit<AdminCoupon, 'id' | 'uses'>;

export interface AdminOrderRow {
  id: string;
  number: number;
  status: OrderStatus;
  paymentMethod: 'pix' | 'card';
  totalCents: number;
  createdAt: string;
  paidAt: string | null;
  trackingCode: string | null;
  customerName: string;
  customerEmail: string;
  itemCount: number;
}

export interface AdminOrder extends Order {
  customer: { name: string; email: string };
  nextStatuses: OrderStatus[];
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'admin';
  emailVerified: boolean;
  blockedAt: string | null;
  createdAt: string;
  orderCount: number;
}

export interface AuditEntry {
  id: number;
  action: string;
  target: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  actorName: string | null;
}

/** Cliente da API de admin. Todas as rotas são conferidas no servidor (sessão de admin com 2FA). */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/admin`;

  products(busca = '') {
    return this.http.get<AdminProduct[]>(`${this.base}/products`, { params: busca ? new HttpParams().set('busca', busca) : undefined });
  }
  createProduct(body: ProductInput) {
    return this.http.post<{ id: string; slug: string }>(`${this.base}/products`, body);
  }
  updateProduct(id: string, body: ProductInput) {
    return this.http.put<{ id: string; slug: string }>(`${this.base}/products/${id}`, body);
  }
  deleteProduct(id: string) {
    return this.http.delete<{ archived: boolean }>(`${this.base}/products/${id}`);
  }

  coupons() {
    return this.http.get<AdminCoupon[]>(`${this.base}/coupons`);
  }
  saveCoupon(id: string | null, body: CouponInput) {
    return id ? this.http.put<{ id: string }>(`${this.base}/coupons/${id}`, body) : this.http.post<{ id: string }>(`${this.base}/coupons`, body);
  }
  deleteCoupon(id: string) {
    return this.http.delete<{ archived: boolean }>(`${this.base}/coupons/${id}`);
  }

  orders(status = '') {
    return this.http.get<AdminOrderRow[]>(`${this.base}/orders`, { params: status ? new HttpParams().set('status', status) : undefined });
  }
  order(id: string) {
    return this.http.get<AdminOrder>(`${this.base}/orders/${id}`);
  }
  setOrderStatus(id: string, status: OrderStatus, trackingCode?: string) {
    return this.http.patch<AdminOrder>(`${this.base}/orders/${id}/status`, { status, ...(trackingCode ? { trackingCode } : {}) });
  }

  users(busca = '') {
    return this.http.get<AdminUser[]>(`${this.base}/users`, { params: busca ? new HttpParams().set('busca', busca) : undefined });
  }
  setBlocked(id: string, blocked: boolean) {
    return this.http.patch<void>(`${this.base}/users/${id}/blocked`, { blocked });
  }

  audit() {
    return this.http.get<AuditEntry[]>(`${this.base}/audit`);
  }
}
