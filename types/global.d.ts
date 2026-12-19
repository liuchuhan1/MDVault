import type { Api } from './shared';

declare global {
  interface Window {
    api: Api;
  }
}

export {};
