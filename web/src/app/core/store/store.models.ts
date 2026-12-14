export type Category = 'camisa' | 'treino' | 'casual' | 'acessorio';
export type Size = 'P' | 'M' | 'G' | 'GG' | 'XG' | 'U';
export type KitPattern = 'solid' | 'stripes' | 'hoops' | 'sash' | 'band';

export interface ClubArt {
  primaryColor: string;
  secondaryColor: string;
  kitPattern: KitPattern;
  abbreviation: string;
}

export interface Club extends ClubArt {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  logoUrl: string | null;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: Category;
  priceCents: number;
  compareAtCents: number | null;
  featured: boolean;
  club: Club | null;
  sizes: { size: Size; available: boolean; few: boolean }[];
  /** Foto da loja oficial (caminho na API); null = camisa desenhada. */
  image: string | null;
  /** Página do produto na loja oficial do clube. */
  sourceUrl: string | null;
}

export interface ProductPage {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
}

/** O carrinho guarda só isto. Preço e total sempre vêm do servidor. */
export interface CartItem {
  productId: string;
  size: Size;
  quantity: number;
}

export interface QuoteLine {
  productId: string;
  size: Size;
  quantity: number;
  name?: string;
  slug?: string;
  category?: Category;
  club?: ClubArt | null;
  image?: string | null;
  unitPriceCents?: number;
  lineTotalCents?: number;
  maxQuantity?: number;
  unavailable: boolean;
}

export interface Totals {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
}

export interface Quote {
  lines: QuoteLine[];
  issues: string[];
  coupon: { code: string; applied: boolean; message: string } | null;
  totals: Totals;
  cardEnabled: boolean;
}

export type OrderStatus = 'pending_payment' | 'paid' | 'preparing' | 'shipped' | 'delivered' | 'cancelled' | 'expired';

export interface Shipping {
  name: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
}

export interface Order extends Totals {
  id: string;
  number: number;
  status: OrderStatus;
  paymentMethod: 'pix' | 'card';
  couponCode: string | null;
  shipping: Shipping;
  items: { name: string; size: string; unitPriceCents: number; quantity: number; slug: string | null; category: Category | null; club: ClubArt | null; image: string | null }[];
  pix: { code: string; qrDataUrl: string } | null;
  trackingCode: string | null;
  paidAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderSummary {
  id: string;
  number: number;
  status: OrderStatus;
  paymentMethod: 'pix' | 'card';
  totalCents: number;
  createdAt: string;
  itemCount: number;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Aguardando pagamento',
  paid: 'Pago',
  preparing: 'Em separação',
  shipped: 'Enviado',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  camisa: 'Camisas',
  treino: 'Treino',
  casual: 'Casual',
  acessorio: 'Acessórios',
};
