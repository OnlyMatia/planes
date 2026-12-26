'use client';

import { Cloud, Clouds } from '@react-three/drei';
import { useMemo } from 'react';

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAP_SIZE = 2600;
const COUNT = 120;
const SEGMENTS = 30;

const BANDS = [
  { chance: 0.4, y: [-280, -170], bounds: [280, 70, 280], volume: 280, color: [0.36, 0.31, 0.27] },
  { chance: 0.2, y: [-90, 70], bounds: [130, 130, 130], volume: 190, color: [0.5, 0.43, 0.36] },
  { chance: 0.4, y: [190, 280], bounds: [300, 60, 300], volume: 280, color: [0.44, 0.38, 0.32] },
];

function pickBand(v) {
  let acc = 0;
  for (const band of BANDS) {
    acc += band.chance;
    if (v < acc) return band;
  }
  return BANDS[BANDS.length - 1];
}

export default function StormClouds() {
  const clouds = useMemo(() => {
    const r = rng(11);
    return Array.from({ length: COUNT }, (_, i) => {
      const band = pickBand(r());
      return {
        seed: i + 1,
        bounds: band.bounds,
        volume: band.volume * (0.7 + r() * 0.6),
        color: band.color.map((v) => v * (0.75 + r() * 0.5)),
        position: [(r() - 0.5) * MAP_SIZE, band.y[0] + r() * (band.y[1] - band.y[0]), (r() - 0.5) * MAP_SIZE],
      };
    });
  }, []);

  return (
    <Clouds limit={COUNT * SEGMENTS} texture="/cloud.png">
      {clouds.map((c) => (
        <Cloud
          key={c.seed}
          seed={c.seed}
          position={c.position}
          segments={SEGMENTS}
          bounds={c.bounds}
          volume={c.volume}
          concentrate="inside"
          smallestVolume={0.45}
          growth={4}
          speed={0.08}
          fade={120}
          color={c.color}
          opacity={0.95}
        />
      ))}
    </Clouds>
  );
}
