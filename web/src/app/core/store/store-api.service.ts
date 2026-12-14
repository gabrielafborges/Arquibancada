import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import type { CartItem, Club, Order, OrderSummary, Product, ProductPage, Quote, Shipping } from './store.models';

export interface CatalogFilters {
  clube?: string;
  categoria?: string;
  busca?: string;
  ordem?: string;
  pagina?: number;
}

@Injectable({ providedIn: 'root' })
export class StoreApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/store`;

  config() {
    return this.http.get<{ cardEnabled: boolean; pixEnabled: boolean }>(`${this.base}/config`);
  }

  clubs() {
    return this.http.get<Club[]>(`${this.base}/clubs`);
  }

  products(filters: CatalogFilters) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== '' && v !== null) params = params.set(k, String(v));
    return this.http.get<ProductPage>(`${this.base}/products`, { params });
  }

  product(slug: string) {
    return this.http.get<Product>(`${this.base}/products/${encodeURIComponent(slug)}`);
  }

  quote(items: CartItem[], couponCode?: string) {
    return this.http.post<Quote>(`${this.base}/quote`, { items, ...(couponCode ? { couponCode } : {}) });
  }

  checkout(body: { items: CartItem[]; couponCode?: string; paymentMethod: 'pix' | 'card'; shipping: Shipping }) {
    return this.http.post<{ order: Order; checkoutUrl?: string }>(`${this.base}/orders`, body);
  }

  orders() {
    return this.http.get<OrderSummary[]>(`${this.base}/orders`);
  }

  order(id: string) {
    return this.http.get<Order>(`${this.base}/orders/${encodeURIComponent(id)}`);
  }

  cancel(id: string) {
    return this.http.post<{ message: string }>(`${this.base}/orders/${encodeURIComponent(id)}/cancel`, {});
  }
}
