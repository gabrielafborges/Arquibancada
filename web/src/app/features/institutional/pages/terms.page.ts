import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_INFO } from '@core/site-info';
import { DOC_STYLES } from './doc.styles';

@Component({
  selector: 'app-terms-page',
  imports: [RouterLink],
  template: `
    <section class="page">
      <div class="container doc">
        <h1 class="display">Termos de uso</h1>
        <p class="updated">Atualizado em {{ info.updatedAt }}</p>

        <h2>1. O que é este site</h2>
        <p>
          A Arquibancada é um projeto pessoal de portfólio, sem fins comerciais e sem vínculo com a CBF, com a ESPN ou com os clubes. Ao usar
          o site, você concorda com estes termos.
        </p>

        <h2>2. Loja de demonstração</h2>
        <p>
          A loja existe para demonstrar um fluxo de compra completo. <strong>Nenhum pagamento é cobrado</strong>: o Pix é simulado e o cartão
          funciona apenas em modo de teste. Nenhum produto é enviado. Fotos, nomes e preços vêm das lojas oficiais dos clubes ou de lojas
          autorizadas, apenas para ilustrar; para comprar de verdade, use o link para a loja na página de cada produto.
        </p>

        <h2>3. Sua conta</h2>
        <ul>
          <li>Você é responsável por manter sua senha em segredo e pelas ações feitas na sua conta.</li>
          <li>Não é permitido tentar acessar contas de outras pessoas, burlar limites do sistema ou sobrecarregar o site.</li>
          <li>Contas usadas para abuso podem ser bloqueadas.</li>
        </ul>

        <h2>4. Conteúdo de terceiros</h2>
        <p>
          Notícias, vídeos e estatísticas vêm da ESPN, os elencos e as fotos dos jogadores vêm dos sites oficiais dos clubes, e parte das
          tabelas vem da Wikipédia. Os links de notícias abrem no site de
          origem, que tem seus próprios termos. Nomes, marcas e escudos pertencem aos seus donos e aparecem apenas para identificar os clubes.
          Os dados podem ter atrasos ou erros da fonte.
        </p>

        <h2>5. Disponibilidade</h2>
        <p>O site pode ficar fora do ar ou mudar sem aviso, por se tratar de um projeto pessoal.</p>

        <h2>6. Privacidade</h2>
        <p>O tratamento dos seus dados está descrito na <a routerLink="/privacidade">política de privacidade</a>.</p>

        <h2>7. Contato</h2>
        <p>Dúvidas sobre estes termos: <a [href]="'mailto:' + info.email">{{ info.email }}</a>.</p>
      </div>
    </section>
  `,
  styles: DOC_STYLES,
})
export class TermsPage {
  protected readonly info = SITE_INFO;
}
