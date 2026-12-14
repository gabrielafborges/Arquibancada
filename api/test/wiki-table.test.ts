import { describe, expect, it } from 'vitest';
import { parseSportsTable, zoneFromLegend } from '../src/football/wiki-table.js';

const SAMPLE = `Texto antes.
{{#invoke:sports table|main|style=WDL
|section=First stage
|team1=AAA|name_AAA=[[Clube A]]
|win_AAA=1|draw_AAA=0|loss_AAA=0|gf_AAA=1|ga_AAA=0
}}
==Final==
<onlyinclude>{{#invoke:sports table|main|style=WDL
|col_CL=green1|text_CL=Qualified for the [[2004 Copa Libertadores|2004 Copa Libertadores]] group stage
|col_PL=blue1|text_PL=Qualified for the Copa Libertadores second stage
|col_R=red1|text_R=Relegation to [[Série B]]
|result1=CL|result2=PL|result3=R
|team1=CRU|name_CRU=[[Cruzeiro Esporte Clube|Cruzeiro]]
|team2=SAN|name_SAN=[[Santos FC|Santos]] {{small|(C)}}
|team3=BAH|name_BAH=[[Esporte Clube Bahia|Bahia]]
<!-- comentário com |team4=XXX -->
|win_CRU=31|draw_CRU=7|loss_CRU=8|gf_CRU=102|ga_CRU=47
|win_SAN=25|draw_SAN=12|loss_SAN=9|gf_SAN=93|ga_SAN=60|adjust_points_SAN=-3
|win_BAH=12|draw_BAH=10|loss_BAH=24|gf_BAH=59|ga_BAH=85
}}</onlyinclude>`;

describe('tabela da Wikipédia', () => {
  const table = parseSportsTable(SAMPLE)!;

  it('usa a última tabela da página (a classificação final)', () => {
    expect(table.rows.map((r) => r.code)).toEqual(['CRU', 'SAN', 'BAH']);
  });

  it('lê números, link do clube e ajuste de pontos', () => {
    expect(table.rows[0]).toMatchObject({ position: 1, link: 'Cruzeiro Esporte Clube', wins: 31, draws: 7, losses: 8, goalsFor: 102, goalsAgainst: 47, points: 100 });
    expect(table.rows[1]).toMatchObject({ link: 'Santos FC', adjustment: -3, points: 84 });
  });

  it('liga cada posição à zona da legenda', () => {
    expect(table.rows.map((r) => zoneFromLegend(table.legend[r.result ?? '']))).toEqual(['libertadores', 'pre_libertadores', 'rebaixamento']);
    expect(zoneFromLegend('Qualified for the Copa Sudamericana')).toBe('sulamericana');
    expect(zoneFromLegend('Qualified for 2004 Copa Libertadores and 2004 Copa Sudamericana')).toBe('libertadores');
    expect(zoneFromLegend(undefined)).toBeNull();
    // Antes de 2017 a "second stage" da Libertadores era a fase de grupos.
    expect(zoneFromLegend('2013 Copa Libertadores Second Stage', 2012)).toBe('libertadores');
    expect(zoneFromLegend('2013 Copa Libertadores First Stage', 2012)).toBe('pre_libertadores');
    expect(zoneFromLegend('Copa Libertadores second stage', 2024)).toBe('pre_libertadores');
  });

  it('entende o formato novo (team_order) e o texto dentro de {{nowrap}}', () => {
    const novo = parseSportsTable(`{{#invoke:Sports table|main|style=WDL
|team_order=BOT, PAL, CUI
|name_BOT=[[Botafogo de Futebol e Regatas|Botafogo]]
|name_PAL=[[Sociedade Esportiva Palmeiras|Palmeiras]]
|name_CUI=[[Cuiabá Esporte Clube|Cuiabá]]
|result1=LIBG |result2=LIB2 |result3=REL
|col_LIBG=green1 |text_LIBG=Qualification for [[2025 Copa Libertadores#Group stage|Copa Libertadores group stage]]
|col_LIB2=green2 |text_LIB2={{nowrap|Qualification for [[2025 Copa Libertadores|Copa Libertadores]] second stage}}
|col_REL=red1 |text_REL=Relegation to [[2025 Campeonato Brasileiro Série B|Série B]]
|win_BOT=23|draw_BOT=10|loss_BOT=5|gf_BOT=59|ga_BOT=29
}}`)!;
    expect(novo.rows.map((r) => r.link)).toEqual(['Botafogo de Futebol e Regatas', 'Sociedade Esportiva Palmeiras', 'Cuiabá Esporte Clube']);
    expect(novo.rows[0]!.points).toBe(79);
    expect(novo.rows.map((r) => zoneFromLegend(novo.legend[r.result ?? '']))).toEqual(['libertadores', 'pre_libertadores', 'rebaixamento']);
  });

  it('página sem tabela devolve null', () => {
    expect(parseSportsTable('nada aqui')).toBeNull();
  });
});
