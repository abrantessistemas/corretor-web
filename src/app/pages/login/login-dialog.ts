import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';

@Component({
  selector: 'app-login-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <div class="apple-auth-sheet">
      <header class="auth-header">
        <div class="auth-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <h2>{{ isPrimeiroAcesso() ? 'Criar Novo Acesso' : 'Acessar Conta' }}</h2>
        <p>
          {{
            isPrimeiroAcesso()
              ? 'Primeiro acesso validado. Defina seu usuário e senha.'
              : 'Entre para continuar no simulador.'
          }}
        </p>
      </header>

      <div class="auth-body">
        @if (!isPrimeiroAcesso()) {
          <form [formGroup]="loginForm" (ngSubmit)="onSubmitLogin()" id="login-form" class="auth-form">
            <label class="field">
              <span>Usuário</span>
              <input
                type="text"
                formControlName="usuario"
                autocomplete="username"
                placeholder="Digite seu usuário"
                autofocus
              />
              @if (loginForm.controls.usuario.touched && loginForm.controls.usuario.hasError('required')) {
                <small class="field-error">Informe o usuário</small>
              }
            </label>

            <label class="field">
              <span>Senha</span>
              <div class="password-wrap">
                <input
                  [type]="hideSenhaLogin() ? 'password' : 'text'"
                  formControlName="senha"
                  autocomplete="current-password"
                  placeholder="Digite sua senha"
                />
                <button
                  type="button"
                  class="eye-btn"
                  aria-label="Alternar visibilidade da senha"
                  (click)="hideSenhaLogin.set(!hideSenhaLogin())"
                >
                  @if (hideSenhaLogin()) {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  } @else {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
              @if (loginForm.controls.senha.touched && loginForm.controls.senha.hasError('required')) {
                <small class="field-error">Informe a senha</small>
              }
            </label>

            @if (loginForm.hasError('invalidCredentials')) {
              <div class="alert-error" role="alert">Usuário ou senha incorretos.</div>
            }
          </form>
        } @else {
          <form [formGroup]="cadastroForm" (ngSubmit)="onSalvarNovoUsuario()" id="cadastro-form" class="auth-form">
            <label class="field">
              <span>Novo Usuário</span>
              <input
                type="text"
                formControlName="novoUsuario"
                autocomplete="username"
                placeholder="Escolha um usuário"
              />
              @if (cadastroForm.controls.novoUsuario.touched && cadastroForm.controls.novoUsuario.hasError('required')) {
                <small class="field-error">Usuário é obrigatório</small>
              }
              @if (cadastroForm.controls.novoUsuario.hasError('userExists')) {
                <small class="field-error">Usuário já em uso</small>
              }
            </label>

            <label class="field">
              <span>Nova Senha</span>
              <div class="password-wrap">
                <input
                  [type]="hideNovaSenha() ? 'password' : 'text'"
                  formControlName="novaSenha"
                  autocomplete="new-password"
                  placeholder="Crie uma nova senha"
                />
                <button
                  type="button"
                  class="eye-btn"
                  aria-label="Alternar visibilidade da nova senha"
                  (click)="hideNovaSenha.set(!hideNovaSenha())"
                >
                  @if (hideNovaSenha()) {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  } @else {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
              @if (cadastroForm.controls.novaSenha.touched && cadastroForm.controls.novaSenha.hasError('required')) {
                <small class="field-error">Senha é obrigatória</small>
              }
            </label>

            <label class="field">
              <span>Confirmar Nova Senha</span>
              <div class="password-wrap">
                <input
                  [type]="hideConfirmarSenha() ? 'password' : 'text'"
                  formControlName="confirmarSenha"
                  autocomplete="new-password"
                  placeholder="Confirme a nova senha"
                />
                <button
                  type="button"
                  class="eye-btn"
                  aria-label="Alternar visibilidade da confirmação"
                  (click)="hideConfirmarSenha.set(!hideConfirmarSenha())"
                >
                  @if (hideConfirmarSenha()) {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  } @else {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
              @if (cadastroForm.controls.confirmarSenha.touched && cadastroForm.controls.confirmarSenha.hasError('required')) {
                <small class="field-error">Confirmação é obrigatória</small>
              }
              @if (cadastroForm.hasError('senhasDiferentes') && cadastroForm.controls.confirmarSenha.touched) {
                <small class="field-error">As senhas não coincidem</small>
              }
            </label>
          </form>
        }
      </div>

      <footer class="auth-actions">
        <button type="button" class="btn-cancel" (click)="dialogRef.close(false)">Cancelar</button>
        @if (!isPrimeiroAcesso()) {
          <button
            type="submit"
            form="login-form"
            class="btn-submit"
            [disabled]="loginForm.invalid || isSubmitting()">
            {{ isSubmitting() ? 'Entrando…' : 'Entrar' }}
          </button>
        } @else {
          <button
            type="submit"
            form="cadastro-form"
            class="btn-submit"
            [disabled]="cadastroForm.invalid || isSubmitting()">
            {{ isSubmitting() ? 'Salvando…' : 'Salvar' }}
          </button>
        }
      </footer>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Inter', system-ui, sans-serif;
      color: #1d1d1f;
    }

    *, *::before, *::after { box-sizing: border-box; }

    .apple-auth-sheet {
      padding: 24px 22px 20px;
      background: #ffffff;
      border-radius: 22px;
    }

    @media (prefers-color-scheme: dark) {
      .apple-auth-sheet {
        background: #1c1c1e;
        color: #f5f5f7;
      }
    }

    .auth-header {
      text-align: center;
      margin-bottom: 18px;

      h2 {
        margin: 10px 0 4px;
        font-size: 1.2rem;
        font-weight: 700;
        letter-spacing: -0.02em;
      }

      p {
        margin: 0;
        font-size: 0.82rem;
        color: #6e6e73;
      }
    }

    .auth-badge {
      width: 44px;
      height: 44px;
      margin: 0 auto;
      border-radius: 13px;
      background: rgba(0, 122, 255, 0.12);
      color: #007aff;
      display: grid;
      place-items: center;
      svg { width: 20px; height: 20px; }
    }

    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 5px;

      > span {
        font-size: 0.76rem;
        font-weight: 600;
        color: #6e6e73;
      }

      input {
        width: 100%;
        height: 42px;
        border-radius: 11px;
        border: 1px solid rgba(0, 0, 0, 0.16);
        background: #f5f5f7;
        color: #1d1d1f;
        padding: 0 12px;
        font-family: inherit;
        font-size: 0.92rem;
        outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;

        &:focus {
          background: #ffffff;
          border-color: #007aff;
          box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.16);
        }
      }
    }

    .password-wrap {
      position: relative;
      display: flex;
      align-items: center;

      input {
        padding-right: 42px;
      }
    }

    .eye-btn {
      position: absolute;
      right: 6px;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 0;
      background: transparent;
      color: #6e6e73;
      display: grid;
      place-items: center;
      cursor: pointer;
      svg { width: 17px; height: 17px; }
      &:hover { color: #1d1d1f; background: rgba(0, 0, 0, 0.05); }
    }

    .field-error {
      font-size: 0.74rem;
      color: #ff3b30;
      font-weight: 600;
    }

    .alert-error {
      padding: 9px 12px;
      border-radius: 10px;
      background: rgba(255, 59, 48, 0.12);
      color: #b91c1c;
      font-size: 0.8rem;
      font-weight: 600;
    }

    .auth-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 18px;
    }

    .btn-cancel,
    .btn-submit {
      height: 40px;
      padding: 0 18px;
      border-radius: 11px;
      font-family: inherit;
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
      border: 0;
    }

    .btn-cancel {
      background: #f2f2f7;
      color: #1d1d1f;
    }

    .btn-submit {
      background: #007aff;
      color: #ffffff;
      &:disabled { opacity: 0.4; cursor: not-allowed; }
    }
  `]
})
export class LoginDialogComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  readonly dialogRef = inject(MatDialogRef<LoginDialogComponent>);

  readonly isPrimeiroAcesso = signal(false);
  readonly isSubmitting = signal(false);
  readonly hideSenhaLogin = signal(true);
  readonly hideNovaSenha = signal(true);
  readonly hideConfirmarSenha = signal(true);

  readonly loginForm = this.fb.group({
    usuario: ['', Validators.required],
    senha: ['', Validators.required]
  });

  readonly cadastroForm = this.fb.group(
    {
      novoUsuario: ['', Validators.required],
      novaSenha: ['', Validators.required],
      confirmarSenha: ['', Validators.required]
    },
    {
      validators: (group: AbstractControl) => {
        const pass = group.get('novaSenha')?.value;
        const confirm = group.get('confirmarSenha')?.value;
        return pass && confirm && pass !== confirm ? { senhasDiferentes: true } : null;
      }
    }
  );

  private async hashCredentials(user: string, pass: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(`${user}:${pass}`);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async onSubmitLogin(): Promise<void> {
    if (this.loginForm.invalid || this.isSubmitting()) return;
    this.isSubmitting.set(true);

    const { usuario, senha } = this.loginForm.getRawValue();
    const userClean = usuario.trim().toLowerCase();
    const passClean = senha.trim();

    try {
      const isAuthenticated = await this.autenticar(userClean, passClean);
      if (isAuthenticated) {
        sessionStorage.setItem('isLoggedIn', 'true');
        this.dialogRef.close(true);
      } else if (!this.isPrimeiroAcesso()) {
        this.loginForm.setErrors({ invalidCredentials: true });
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async onSalvarNovoUsuario(): Promise<void> {
    if (this.cadastroForm.invalid || this.isSubmitting()) return;
    this.isSubmitting.set(true);

    const { novoUsuario, novaSenha } = this.cadastroForm.getRawValue();
    const userClean = novoUsuario.trim().toLowerCase();
    const passClean = novaSenha.trim();

    if (localStorage.getItem(`user_${userClean}`)) {
      this.cadastroForm.controls.novoUsuario.setErrors({ userExists: true });
      this.isSubmitting.set(false);
      return;
    }

    const tokenHash = await this.hashCredentials(userClean, passClean);
    localStorage.setItem(
      `user_${userClean}`,
      JSON.stringify({
        usuario: userClean,
        token: tokenHash,
        createdAt: new Date().toISOString()
      })
    );

    sessionStorage.setItem('isLoggedIn', 'true');
    this.dialogRef.close(true);
  }

  private async autenticar(user: string, pass: string): Promise<boolean> {
    const data = new Date();
    const ano = data.getFullYear().toString();
    const somaData =
      data.getDate() + (data.getMonth() + 1) + Number(ano.slice(0, 2)) + Number(ano.slice(2, 4));

    const saved = localStorage.getItem(`user_${user}`);
    if (saved) {
      try {
        const hashTentativa = await this.hashCredentials(user, pass);
        return JSON.parse(saved).token === hashTentativa;
      } catch {
        localStorage.removeItem(`user_${user}`);
      }
    }

    if (user === 'user_01' && pass === 'user_01@' + somaData) {
      this.isPrimeiroAcesso.set(true);
      return false;
    }

    return user === 'admin' && pass === 'admin@' + somaData;
  }
}