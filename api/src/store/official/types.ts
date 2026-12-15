/**
 * Produtos reais da loja oficial de cada clube. Cada clube tem um "leitor" em clubs/<slug>.ts que sabe
 * onde a loja guarda o catálogo (API da plataforma, JSON da página, HTML) e devolve os dados crus;
 * a limpeza e a checagem de segurança acontecem num lugar só (sanitize.ts).
 */
import type { HttpGet } from '../../football/squads/types.js';

export type { HttpGet };

/** O que o leitor de um clube devolve: texto como veio da loja, ainda não confiável. */
export interface RawProduct {
  /** Identificador do produto na loja (id, SKU de referência...). Estável entre importações. */
  ref: string | number;
  name: string;
  /** Descrição em texto ou HTML (as tags são removidas depois). */
  description?: string | null;
  /** Preço atual. Número em reais (279.9), em centavos com priceInCents, ou texto ("R$ 279,90"). */
  price: number | string;
  /** Preço "de" (antes do desconto), se a loja mostrar. */
  listPrice?: number | string | null;
  /** true quando price/listPrice já vêm em centavos. */
  priceInCents?: boolean;
  /** URL absoluta da foto principal (fundo claro, de preferência a de frente). */
  image: string;
  /** Outras fotos do produto, na ordem da loja. A vitrine usa a primeira que mostra só a peça. */
  images?: string[];
  /** URL absoluta da página do produto na loja oficial. */
  url: string;
  /** Tamanhos como a loja escreve ("P", "GG", "XGG", "2XL", "Único"...) e se há estoque. */
  sizes: { size: string; available: boolean }[];
  /** Categoria da loja, se houver (ajuda a separar camisa de jogo, treino, casual e acessório). */
  category?: string | null;
}

export interface StoreSource {
  /** Slug do clube no nosso banco (ex.: 'cruzeiro'). */
  slug: string;
  /** Página inicial da loja oficial (vai no crédito). */
  store: string;
  /**
   * Domínios permitidos para a página do produto e para a foto (ex.: ['lojacruzeiro.com.br', 'vteximg.com.br']).
   * Subdomínios entram automaticamente; uma entrada com caminho ('cdn.shopify.com/s/files/1/0123') vale só para ele.
   */
  hosts: string[];
  /** Lê os produtos atuais da loja (camisas de jogo primeiro). Pode devolver mais do que o necessário. */
  load(get: HttpGet): Promise<RawProduct[]>;
  /**
   * Busca mais fotos de um produto (ex.: na página dele), quando a listagem só traz fotos com modelo.
   * Opcional: só é chamado se nenhuma foto da listagem servir.
   */
  gallery?(product: { ref: string; url: string }, get: HttpGet): Promise<string[]>;
}
