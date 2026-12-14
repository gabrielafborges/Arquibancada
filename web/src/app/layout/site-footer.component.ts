import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_INFO } from '@core/site-info';

@Component({
  selector: 'app-site-footer',
  imports: [RouterLink],
  template: `
    <footer class="footer stage">
      <div class="container cols">
        <div class="about">
          <strong class="brand">Arquibancada</strong>
          <p>
            Projeto pessoal de portfólio, não oficial e sem vínculo com a CBF ou com os clubes. Nomes e escudos pertencem aos seus donos. A loja é
            de demonstração: os pagamentos são de teste e nada é cobrado.
          </p>
        </div>
        <nav aria-label="Navegue">
          <strong class="brand">Navegue</strong>
          <ul>
            <li><a routerLink="/tabela">Tabela</a></li>
            <li><a routerLink="/jogos">Jogos</a></li>
            <li><a routerLink="/novidades-da-bola">Novidades da bola</a></li>
            <li><a routerLink="/loja">Loja</a></li>
            <li><a routerLink="/tour">Tour</a></li>
          </ul>
        </nav>
        <nav aria-label="Institucional">
          <strong class="brand">Institucional</strong>
          <ul>
            <li><a routerLink="/sobre">Sobre nós</a></li>
            <li><a routerLink="/termos">Termos de uso</a></li>
            <li><a routerLink="/privacidade">Política de privacidade</a></li>
          </ul>
        </nav>
        <div>
          <strong class="brand">Contato</strong>
          <ul>
            <li><a [href]="'mailto:' + info.email">{{ info.email }}</a></li>
            <li><a [href]="'tel:' + info.phoneHref">{{ info.phone }}</a></li>
          </ul>
        </div>
      </div>
      <div class="container bottom">
        <p>© {{ year }} Arquibancada · Dados de jogos e notícias: ESPN · Tabelas: ESPN e Wikipédia</p>
      </div>
    </footer>
  `,
  styles: `
    .footer { padding-top: var(--space-8); }
    .cols { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1fr; gap: var(--space-6); }
    .brand { font-weight: 700; font-size: 15px; }
    p { margin: var(--space-3) 0 0; max-width: 46ch; font-size: 14px; line-height: 1.6; color: var(--text-3); }
    ul { display: grid; gap: var(--space-2); margin: var(--space-3) 0 0; padding: 0; list-style: none; font-size: 14px; }
    a { color: var(--text-2); text-decoration: none; }
    .bottom { margin-top: var(--space-6); padding-block: var(--space-4) var(--space-5); border-top: 1px solid var(--line); }
    .bottom p { max-width: none; margin: 0; font-size: 13px; }
    @media (hover: hover) and (pointer: fine) {
      a:hover { color: var(--text); text-decoration: underline; }
    }
    @media (max-width: 900px) {
      .cols { grid-template-columns: 1fr 1fr; }
      .about { grid-column: 1 / -1; }
    }
  `,
})
export class SiteFooterComponent {
  protected readonly info = SITE_INFO;
  protected readonly year = new Date().getFullYear();
}
