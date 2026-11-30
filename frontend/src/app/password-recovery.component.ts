import {Component, DestroyRef, EventEmitter, Output, inject, signal} from '@angular/core';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {FormControl, ReactiveFormsModule} from '@angular/forms';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {finalize} from 'rxjs';
import {environment} from '../environments/environment';
import {LanguageComponent, TranslatePipe} from './language.component';

@Component({
  selector:'app-password-recovery', standalone:true,
  imports:[ReactiveFormsModule, LanguageComponent, TranslatePipe],
  template:`
    <section class="recovery" aria-labelledby="recovery-heading">
      <app-language-selector [compact]="true" />
      <h2 id="recovery-heading">{{ 'Reset your password' | translate }}</h2>
      @if (complete()) {
        <p role="status">{{ 'Password updated. Sign in with your new password.' | translate }}</p>
      } @else {
        <form (submit)="submit(); $event.preventDefault()">
          @if (!challenge()) {
            <label for="recovery-phone">{{ 'Registered WhatsApp number' | translate }}</label>
            <input id="recovery-phone" type="tel" autocomplete="tel" maxlength="24" [formControl]="phone" required>
          } @else {
            <p role="status">{{ 'If this account is eligible, a code will arrive on its registered WhatsApp number. Otherwise contact your administrator.' | translate }}</p>
            <label for="recovery-code">{{ 'WhatsApp verification code' | translate }}</label>
            <input id="recovery-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" [formControl]="code" required>
            <p class="hint">{{ 'The code expires after 10 minutes. Never share it.' | translate }}</p>
            <label for="recovery-password">{{ 'New password' | translate }}</label>
            <input id="recovery-password" type="password" autocomplete="new-password" minlength="15" maxlength="1024" [formControl]="password" required>
            <p class="hint">{{ 'Use at least 15 characters.' | translate }}</p>
            <label for="recovery-confirm">{{ 'Confirm new password' | translate }}</label>
            <input id="recovery-confirm" type="password" autocomplete="new-password" maxlength="1024" [formControl]="confirmation" required>
          }
          @if (error()) { <p class="error" role="alert">{{ error() | translate }}</p> }
          <button type="submit" [disabled]="busy()">{{ (busy() ? 'Please wait...' : challenge() ? 'Reset password' : 'Send WhatsApp code') | translate }}</button>
          @if (challenge()) {
            <button class="secondary" type="button" [disabled]="busy() || remaining() > 0" (click)="requestCode()">{{ 'Send a new code' | translate }} @if (remaining() > 0) { ({{ remaining() }}s) }</button>
          }
        </form>
      }
      <button class="secondary" type="button" [disabled]="busy()" (click)="closed.emit()">{{ 'Back to sign in' | translate }}</button>
    </section>`,
  styles:[`
    :host { display:block; width:100%; max-width:608px; margin:auto; }
    .recovery { box-sizing:border-box; padding:40px; background:#fff; border:1px solid #c5d9e7; border-radius:8px; color:#123f58; }
    h2 { font-size:28px; margin:28px 0 20px; overflow-wrap:anywhere; }
    form { display:grid; gap:12px; min-width:0; }
    label { font-weight:600; margin-top:8px; }
    p { line-height:1.5; overflow-wrap:anywhere; }
    .hint { margin:0 0 8px; font-size:13px; color:#526777; }
    input { width:100%; min-width:0; box-sizing:border-box; border:1px solid #9fbfcf; border-radius:6px; padding:14px; font:inherit; }
    button { width:100%; min-height:48px; padding:12px; border:1px solid transparent; border-radius:6px; background:#087c8b; color:white; font:inherit; font-weight:600; cursor:pointer; white-space:normal; }
    button:disabled { opacity:.6; cursor:default; }
    .secondary { margin-top:12px; background:#fff; border-color:#9fbfcf; color:#174f70; }
    .error { color:#b02020; margin:4px 0; }
    :is(button,input):focus-visible { outline:3px solid #1486de; outline-offset:3px; }
    @media(max-width:600px) { .recovery { padding:24px 20px; } h2 { font-size:24px; } }
  `]
})
export class PasswordRecoveryComponent {
  @Output() readonly closed = new EventEmitter<void>();
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly url = `${environment.apiUrl}/auth/password-recovery`;
  readonly phone = new FormControl('', {nonNullable:true});
  readonly code = new FormControl('', {nonNullable:true});
  readonly password = new FormControl('', {nonNullable:true});
  readonly confirmation = new FormControl('', {nonNullable:true});
  readonly busy = signal(false);
  readonly error = signal('');
  readonly challenge = signal('');
  readonly complete = signal(false);
  readonly remaining = signal(0);
  constructor() {
    const timer = setInterval(() => this.remaining.update(value => Math.max(0,value-1)), 1000);
    this.destroy.onDestroy(() => clearInterval(timer));
  }
  private failure(error:HttpErrorResponse):void {
    this.error.set(error.status === 429 ? 'Too many attempts. Please wait before trying again.' :
      error.status === 400 ? 'Check your details. The code may be invalid or expired.' :
      'WhatsApp password recovery is temporarily unavailable. Contact your administrator.');
  }
  requestCode():void {
    if (this.busy() || this.remaining() > 0) return;
    this.error.set(''); this.busy.set(true);
    this.http.post<{challengeId:string;resendAfterSeconds:number}>(`${this.url}/request`, {telephoneNumber:this.phone.value})
      .pipe(takeUntilDestroyed(this.destroy),finalize(() => this.busy.set(false))).subscribe({
        next:result => { this.challenge.set(result.challengeId); this.code.reset(); this.remaining.set(result.resendAfterSeconds); },
        error:error => this.failure(error)
      });
  }
  submit():void {
    if (this.busy()) return;
    if (!this.challenge()) { this.requestCode(); return; }
    this.error.set('');
    if (!/^\d{6}$/.test(this.code.value) || [...this.password.value].length < 15) {
      this.error.set('Enter the six-digit code and a password of at least 15 characters.'); return;
    }
    if (this.password.value !== this.confirmation.value) { this.error.set('The passwords do not match.'); return; }
    this.busy.set(true);
    this.http.post(`${this.url}/reset`, {challengeId:this.challenge(), code:this.code.value, password:this.password.value})
      .pipe(takeUntilDestroyed(this.destroy),finalize(() => this.busy.set(false))).subscribe({
        next:() => { this.password.reset(); this.confirmation.reset(); this.code.reset(); this.challenge.set(''); this.complete.set(true); },
        error:error => this.failure(error)
      });
  }
}
