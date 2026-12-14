/**
 * Elenco lido do site oficial de cada clube. Cada clube tem um "leitor" em clubs/<slug>.ts que sabe
 * onde o site guarda a lista de jogadores (HTML, JSON interno, API do CMS) e devolve os dados crus;
 * a limpeza e a checagem de segurança acontecem num lugar só (sanitize.ts).
 */

/** "Outros": o site do clube não informou a posição. */
export type SquadGroup = 'Goleiros' | 'Defensores' | 'Meio-campistas' | 'Atacantes' | 'Outros';

/** O que o leitor de um clube devolve: texto como veio do site, ainda não confiável. */
export interface RawPlayer {
  name: string;
  /** Número da camisa, se o site mostrar. */
  number?: string | number | null;
  /** Posição como o site escreve ("Goleiro", "Zagueiro", "Lateral-esquerdo", "Meia", "Atacante"...). */
  position?: string | null;
  /** URL absoluta da foto do jogador no site/CDN do clube. */
  photo?: string | null;
  /** País de nascimento ou nacionalidade, se houver. */
  nationality?: string | null;
  /** Data de nascimento (qualquer formato que o site use), se houver. */
  birthDate?: string | null;
}

/** Faz GET e devolve o corpo como texto. Lança erro se a resposta não for 2xx. */
export type HttpGet = (url: string, init?: { headers?: Record<string, string> }) => Promise<string>;

/** Baixa um arquivo (a foto original) e devolve os bytes. */
export type HttpBytes = (url: string) => Promise<Buffer>;

export interface SquadSource {
  /** Slug do clube no nosso banco (ex.: 'cruzeiro'). */
  slug: string;
  /** Página pública de elenco no site do clube (vai no crédito "Fonte"). */
  page: string;
  /**
   * Domínios de onde as fotos podem vir (ex.: ['cruzeiro.com.br', 'cdn.cruzeiro.com.br']).
   * Subdomínios entram automaticamente. Foto de outro domínio é descartada.
   */
  photoHosts: string[];
  /** Lê o elenco masculino profissional atual. */
  load(get: HttpGet): Promise<RawPlayer[]>;
}
