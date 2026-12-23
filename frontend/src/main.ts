import { bootstrapApplication } from '@angular/platform-browser';
import { LocalAppComponent } from './app/local-app.component';
bootstrapApplication(LocalAppComponent).catch(() => document.body.textContent = 'No se pudo iniciar Registro MRI. Cierre y vuelva a abrir la aplicación.');
