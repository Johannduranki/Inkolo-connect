import 'zone.js';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { authInterceptor } from './app/auth.interceptor';
import { nativeApiInterceptor } from './app/native-api.interceptor';

const payments=document.querySelector('duranki-payment-header')!==null && location.pathname.replace(/\/$/,'')==='/payments/cycle';
const root=payments ? import('./app/payment-member-bar.component').then(m=>m.PaymentMemberBarComponent) : Promise.resolve(AppComponent);
root.then(component=>bootstrapApplication(component, {
  providers: [
    provideHttpClient(withInterceptors([nativeApiInterceptor, authInterceptor])),
    payments ? provideRouter(routes,withDisabledInitialNavigation()) : provideRouter(routes)
  ]
})).catch((error) => console.error(error));
