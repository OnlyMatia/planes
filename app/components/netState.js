export const net = { role: 'solo', applying: false, side: 0, out: [], send: null };

export function tell(...event) {
  if (net.role === 'server') net.out.push(event);
}

export function ask(...message) {
  if (net.role === 'client' && !net.applying) net.send?.(message);
}

export function follows() {
  return net.role === 'client' && !net.applying;
}

export const cm = (x) => Math.round(x * 100) / 100;
export const mm = (x) => Math.round(x * 1000) / 1000;
