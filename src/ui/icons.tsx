import type { ReactNode } from "react";
const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const Icons = {
  shape: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><ellipse cx="12" cy="12" rx="8.5" ry="8.5" /><ellipse cx="12" cy="12" rx="5.5" ry="5.5" /></svg>
  ),
  filters: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><path d="M12 3c1 3.8 2.2 5 6 6-3.8 1-5 2.2-6 6-1-3.8-2.2-5-6-6 3.8-1 5-2.2 6-6z" /><path d="M18.5 15.5c.4 1.4.9 1.9 2.3 2.3-1.4.4-1.9.9-2.3 2.3-.4-1.4-.9-1.9-2.3-2.3 1.4-.4 1.9-.9 2.3-2.3z" /></svg>
  ),
  stones: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><path d="M6.5 4h11L21 9l-9 11L3 9z" /><path d="M3 9h18M9 4l-1.5 5L12 20l4.5-11L15 4" /></svg>
  ),
  material: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" stroke="none" /></svg>
  ),
  size: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><rect x="2.5" y="8" width="19" height="8" rx="1.5" /><path d="M6.5 8v3M10.5 8v4.5M14.5 8v3M18.5 8v4.5" /></svg>
  ),
  export: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...P}><path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4.5 16.5v2.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5" /></svg>
  ),
};

const S = (d: ReactNode, size = 18) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...P}>{d}</svg>
);

/** Small line icons for buttons (24px grid, 1.7 stroke, currentColor). */
export const UI = {
  book: () => S(<><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z" /></>),
  plus: () => S(<path d="M12 5v14M5 12h14" />),
  back: () => S(<path d="M15 5l-7 7 7 7" />),
  undo: () => S(<><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>),
  redo: () => S(<><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></>),
  dice: () => S(<><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r=".8" fill="currentColor" /><circle cx="15" cy="15" r=".8" fill="currentColor" /><circle cx="15" cy="9" r=".8" fill="currentColor" /><circle cx="9" cy="15" r=".8" fill="currentColor" /></>),
  save: () => S(<><path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></>),
  link: () => S(<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>),
  more: () => S(<><circle cx="5.5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="18.5" cy="12" r="1" fill="currentColor" /></>),
  search: () => S(<><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>),
  close: () => S(<path d="M6 6l12 12M18 6 6 18" />),
  camera: () => S(<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  ar: () => S(<><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></>),
  rotate: () => S(<><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v4h-4" /></>),
  download: () => S(<><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M5 19h14" /></>),
  upload: () => S(<><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><path d="M5 19h14" /></>),
  folder: () => S(<path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H10l2 2h6.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />),
  check: () => S(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  pen: () => S(<><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z" /><path d="M13.5 7l3 3" /></>),
  eraser: () => S(<><path d="M9 20 3.8 14.8a1.8 1.8 0 0 1 0-2.6l8.4-8.4a1.8 1.8 0 0 1 2.6 0l5.4 5.4a1.8 1.8 0 0 1 0 2.6L12 20z" /><path d="M9 20h11M8 10l6 6" /></>),
  image: () => S(<><rect x="4" y="4.5" width="16" height="15" rx="2" /><circle cx="9" cy="9.5" r="1.6" /><path d="m4.5 17 5-5 4 4 2.5-2.5 3.5 3.5" /></>),
  app: () => S(<><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M12 8v6.5M9.2 11.8 12 14.6l2.8-2.8M10.5 18.5h3" /></>),
  light: () => S(<><path d="M9 17.5h6M10 20.5h4" /><path d="M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.6.5 1 1.2 1 2V15.5h4.6v-.1c0-.8.4-1.5 1-2A5.5 5.5 0 0 0 12 3.5z" /></>),
  studio: () => S(<><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>),
  layers: () => S(<><path d="m12 4 8.5 4.5L12 13 3.5 8.5z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5" /><path d="m3.5 16 8.5 4.5 8.5-4.5" /></>),
  eye: () => S(<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>, 16),
  eyeOff: () => S(<><path d="M4 4l16 16" /><path d="M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.5 7.4A16.5 16.5 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1" /></>, 16),
  grip: () => S(<><circle cx="9" cy="6.5" r=".9" fill="currentColor" /><circle cx="15" cy="6.5" r=".9" fill="currentColor" /><circle cx="9" cy="12" r=".9" fill="currentColor" /><circle cx="15" cy="12" r=".9" fill="currentColor" /><circle cx="9" cy="17.5" r=".9" fill="currentColor" /><circle cx="15" cy="17.5" r=".9" fill="currentColor" /></>, 16),
  caret: () => S(<path d="m9 6 6 6-6 6" />, 14),
  trash: () => S(<><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5" /></>),
};
