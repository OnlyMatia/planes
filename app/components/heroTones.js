export const HERO_TONES = ['#ff8a1f', '#ffd21f', '#3fd36b', '#c26bff', '#ff5fa8', '#22d3d3', '#f2f4f5', '#b7e02a'];

export const heroOf = (s) => 1 + (s.id % HERO_TONES.length);
export const heroTone = (s) => HERO_TONES[s.id % HERO_TONES.length];
