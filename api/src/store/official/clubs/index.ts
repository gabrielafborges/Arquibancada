import { combineStores } from '../combine.js';
import { futfanaticsStore } from '../futfanatics.js';
import type { StoreSource } from '../types.js';
import { athleticoPrStore } from './athletico-pr.js';
import { atleticoMgStore } from './atletico-mg.js';
import { bahiaStore } from './bahia.js';
import { botafogoStore } from './botafogo.js';
import { bragantinoStore } from './bragantino.js';
import { coritibaStore } from './coritiba.js';
import { flamengoStore } from './flamengo.js';
import { fluminenseStore } from './fluminense.js';
import { fortalezaStore } from './fortaleza.js';
import { gremioStore } from './gremio.js';
import { mirassolStore } from './mirassol.js';
import { novorizontinoStore } from './novorizontino.js';
import { palmeirasStore } from './palmeiras.js';
import { santosStore } from './santos.js';
import { saoPauloStore } from './sao-paulo.js';

/**
 * Clubes cuja loja oficial bloqueia acesso automático (Corinthians, Cruzeiro, Inter e Vasco) ou não tem
 * catálogo legível (Chapecoense) e o Remo: produtos licenciados da FutFanatics, loja autorizada.
 * A marca indica a fornecedora oficial, cuja camisa conta como camisa de jogo.
 */
const authorized = [
  futfanaticsStore('corinthians', 'sport-club-corinthians-paulista', /nike/i),
  futfanaticsStore('cruzeiro', 'cruzeiro-esporte-clube', /adidas/i),
  futfanaticsStore('internacional', 'sport-club-internacional', /adidas/i),
  futfanaticsStore('vasco', 'club-de-regatas-vasco-da-gama', /nike|kappa/i),
  futfanaticsStore('remo', 'clube-do-remo', /volt/i),
  futfanaticsStore('chapecoense', 'associacao-chapecoense-de-futebol', /kappa/i),
];

/** Leitores das lojas, pelo slug do clube. */
export const storeSources: ReadonlyMap<string, StoreSource> = new Map(
  [
    athleticoPrStore,
    atleticoMgStore,
    bahiaStore,
    botafogoStore,
    bragantinoStore,
    // A loja do Coritiba só tem fotos com modelo; a FutFanatics completa.
    combineStores(coritibaStore, futfanaticsStore('coritiba', 'coritiba-foot-ball-club', /diadora/i)),
    flamengoStore,
    fluminenseStore,
    fortalezaStore,
    gremioStore,
    mirassolStore,
    novorizontinoStore,
    palmeirasStore,
    santosStore,
    saoPauloStore,
    ...authorized,
  ].map((s) => [s.slug, s]),
);
