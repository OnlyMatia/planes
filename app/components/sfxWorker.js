import { renderSound } from './sfxRecipes.js';

self.onmessage = ({ data }) => {
  const sound = renderSound(data.name, data.rate);
  self.postMessage(sound, sound.channels.map((c) => c.buffer));
};
