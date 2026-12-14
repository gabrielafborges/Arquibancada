import type { StoreSource } from '../types.js';
import { athleticoPrStore } from './athletico-pr.js';
import { atleticoMgStore } from './atletico-mg.js';
import { bahiaStore } from './bahia.js';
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

/** Leitores das lojas oficiais, pelo slug do clube. */
export const storeSources: ReadonlyMap<string, StoreSource> = new Map(
  [athleticoPrStore, atleticoMgStore, bahiaStore, bragantinoStore, coritibaStore, flamengoStore, fluminenseStore, fortalezaStore, gremioStore, mirassolStore, novorizontinoStore, palmeirasStore, santosStore, saoPauloStore].map((s) => [s.slug, s]),
);
