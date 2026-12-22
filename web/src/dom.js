export const $ = (s) => document.querySelector(s);
export const press = (s, on) => $(s).setAttribute('aria-pressed', on);
