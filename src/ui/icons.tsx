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
