import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { BackButtonComponent } from '@layout/back-button.component';
import { SiteFooterComponent } from '@layout/site-footer.component';
import { SiteHeaderComponent } from '@layout/site-header.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SiteHeaderComponent, SiteFooterComponent, BackButtonComponent],
  template: `
    <a class="sr-only" href="#conteudo">Pular para o conteúdo</a>
    <app-site-header />
    <app-back-button />
    <main id="conteudo"><router-outlet /></main>
    <app-site-footer />
  `,
  // Página curta: o rodapé fica no fim da tela em vez de deixar uma faixa vazia embaixo.
  styles: `
    :host { position: relative; display: flex; flex-direction: column; min-height: 100svh; }
    main { flex: 1; }
  `,
})
export class AppComponent {}
