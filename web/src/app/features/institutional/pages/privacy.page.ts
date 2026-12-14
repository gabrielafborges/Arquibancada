import { Component } from '@angular/core';
import { SITE_INFO } from '@core/site-info';
import { DOC_STYLES } from './doc.styles';

/** Política de privacidade: descreve exatamente o que o código guarda (conferido no projeto). */
@Component({
  selector: 'app-privacy-page',
  template: `
    <section class="page">
      <div class="container doc">
        <h1 class="display">Política de privacidade</h1>
        <p class="updated">Atualizado em {{ info.updatedAt }}</p>
        <p>Esta política explica quais dados a Arquibancada guarda, para quê e como você pode pedir acesso ou exclusão, nos termos da LGPD (Lei 13.709/2018).</p>

        <h2>Dados que guardamos</h2>
        <ul>
          <li><strong>Conta:</strong> nome, e-mail e senha. A senha é guardada só como hash (argon2id); ninguém consegue lê-la.</li>
          <li><strong>Clube do coração:</strong> o clube que você escolher.</li>
          <li><strong>Pedidos da loja de demonstração:</strong> itens, valores e o endereço de entrega informado.</li>
          <li><strong>Segurança:</strong> para cada sessão, o endereço IP e o navegador usado; ações de administradores ficam num registro de auditoria.</li>
        </ul>

        <h2>Cookies e dados no seu navegador</h2>
        <ul>
          <li><strong>Cookie de sessão</strong> (necessário): mantém você conectado. É HttpOnly, então scripts da página não conseguem lê-lo.</li>
          <li><strong>Carrinho e clube do coração</strong> ficam guardados no próprio navegador (armazenamento local), para funcionar mesmo sem login.</li>
          <li><strong>Não usamos</strong> cookies de publicidade, rastreadores nem ferramentas de análise de terceiros.</li>
        </ul>

        <h2>Com quem os dados são compartilhados</h2>
        <ul>
          <li><strong>Envio de e-mails</strong> (confirmação de conta, pedidos): por um serviço de e-mail transacional, que recebe só o endereço e a mensagem.</li>
          <li><strong>Pagamento com cartão (teste):</strong> os dados do cartão são digitados direto no ambiente do processador de pagamentos e nunca passam pelo nosso servidor.</li>
          <li><strong>CEP:</strong> ao preencher o endereço, o CEP é consultado no ViaCEP para completar rua e cidade.</li>
          <li><strong>Imagens e escudos</strong> são carregados dos servidores da ESPN, que podem registrar o acesso como qualquer site.</li>
          <li>Não vendemos nem cedemos seus dados para ninguém.</li>
        </ul>

        <h2>Por quanto tempo</h2>
        <p>Enquanto sua conta existir. Sessões expiram sozinhas; ao sair, a sessão é apagada.</p>

        <h2>Seus direitos</h2>
        <p>
          Você pode pedir acesso, correção ou exclusão dos seus dados, ou tirar dúvidas, pelo e-mail
          <a [href]="'mailto:' + info.email">{{ info.email }}</a>. Nome e senha também podem ser alterados em "Minha conta".
        </p>
      </div>
    </section>
  `,
  styles: DOC_STYLES,
})
export class PrivacyPage {
  protected readonly info = SITE_INFO;
}
