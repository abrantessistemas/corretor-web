import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'imoveis/:id',
    renderMode: RenderMode.Server
  },
  {
    path: 'home',
    renderMode: RenderMode.Client
  },
  {
    path: 'imoveis/novo',
    renderMode: RenderMode.Client
  },
  {
    path: 'ajustes',
    renderMode: RenderMode.Client
  },
  {
    path: 'payment',
    renderMode: RenderMode.Client
  },
  {
    path: 'oferta',
    renderMode: RenderMode.Client
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];