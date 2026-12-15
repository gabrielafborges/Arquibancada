import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_INFO } from '@core/site-info';
import { DOC_STYLES } from './doc.styles';

@Component({
  selector: 'app-about-page',
  imports: [RouterLink],
  template: `
    <section class="page">
      <div class="container doc">
        <h1 class="display">Sobre nós</h1>
        <p class="lead">A Arquibancada é um portal do Brasileirão feito como projeto pessoal de portfólio.</p>

        <h2>O projeto</h2>
        <p>
          Reúne num lugar só a <a routerLink="/tabela">tabela de todas as edições desde 2000</a>, os <a routerLink="/jogos">jogos</a> com
          estatísticas e escalações, notícias e as <a routerLink="/novidades-da-bola">novidades do mercado</a>, uma página para cada clube, uma
          <a routerLink="/loja">loja de demonstração</a> e o agendamento de tour pelos estádios.
        </p>
        <p>
          O site foi construído do zero com Angular no navegador e uma API própria em Node.js com PostgreSQL. A segurança foi tratada como
          parte do produto: senhas com argon2, sessão em cookie HttpOnly, verificação em duas etapas para administradores, preço e estoque
          sempre calculados no servidor e banco de dados fechado para acesso direto.
        </p>

        <h2>De onde vêm os dados</h2>
        <p>
          Notícias, vídeos, placares e estatísticas de partidas vêm da ESPN; os elencos e as fotos dos jogadores, dos sites oficiais dos
          clubes; fotos, nomes e preços dos produtos da loja, das lojas oficiais de cada clube (ou do fornecedor do uniforme, ou da FutFanatics, loja autorizada), com link para o produto original; as tabelas de 2000 a 2005 e as zonas de classificação, da Wikipédia. Cada conteúdo traz o crédito da fonte. A Arquibancada não tem vínculo com a CBF, com a ESPN nem com os clubes; nomes,
          escudos e fotos de produtos pertencem aos seus donos.
        </p>

        <h2>Fale com a gente</h2>
        <div class="contact">
          <p><strong>E-mail:</strong> <a [href]="'mailto:' + info.email">{{ info.email }}</a></p>
          <p><strong>Telefone:</strong> <a [href]="'tel:' + info.phoneHref">{{ info.phone }}</a></p>
        </div>
      </div>
    </section>
  `,
  styles: DOC_STYLES,
})
export class AboutPage {
  protected readonly info = SITE_INFO;
}
