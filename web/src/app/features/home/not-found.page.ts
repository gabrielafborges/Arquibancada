import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink],
  template: `
    <section class="form-page">
      <div class="form-card">
        <h1>Impedimento!</h1>
        <p>Esta página não existe ou saiu de campo.</p>
        <a class="btn btn-primary" routerLink="/">Voltar ao início</a>
      </div>
    </section>
  `,
})
export class NotFoundPage {}
