import type { SquadSource } from '../types.js';
import athleticoPr from './athletico-pr.js';
import atleticoMg from './atletico-mg.js';
import bahia from './bahia.js';
import bragantino from './bragantino.js';
import corinthians from './corinthians.js';
import coritiba from './coritiba.js';
import cruzeiro from './cruzeiro.js';
import flamengo from './flamengo.js';
import fluminense from './fluminense.js';
import fortaleza from './fortaleza.js';
import gremio from './gremio.js';
import juventude from './juventude.js';
import mirassol from './mirassol.js';
import novorizontino from './novorizontino.js';
import palmeiras from './palmeiras.js';
import santos from './santos.js';
import saoPaulo from './sao-paulo.js';
import vasco from './vasco.js';
import vilaNova from './vila-nova.js';
import vitoria from './vitoria.js';

/** Leitores de elenco de cada clube (um arquivo por clube nesta pasta). */
const all: SquadSource[] = [athleticoPr, atleticoMg, bahia, bragantino, corinthians, coritiba, cruzeiro, flamengo, fluminense, fortaleza, gremio, juventude, mirassol, novorizontino, palmeiras, santos, saoPaulo, vasco, vilaNova, vitoria];

export const squadSources: ReadonlyMap<string, SquadSource> = new Map(all.map((s) => [s.slug, s]));
