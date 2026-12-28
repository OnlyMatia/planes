'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { BloomEffect, EdgeDetectionMode, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CameraHistory } from './cameraHistory.js';
import { ExposureEffect, MeterPass, MotionBlurPass } from './cameraEffects.js';
import { CloudPass } from './CloudPass.js';
import { cloudState } from './cloudParams.js';
import { env } from './environment.js';
import { DecodeEffect, EncodeEffect, GradeEffect, LightShaftsEffect, SharpenEffect } from './effects.js';
import { game } from './game.js';
import { createCloudNoise } from './noise.js';
import { ParticlePass } from './particles.js';
import { onSettings, QUALITY, settings } from './settings.js';

const sunPos = new THREE.Vector3();
const forward = new THREE.Vector3();

function quality() {
  return QUALITY[settings.quality] || QUALITY.high;
}

export default function Effects({ mode = 'ffa' }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const composerRef = useRef(null);
  const shaftsRef = useRef(null);
  const passesRef = useRef(null);

  useEffect(() => {
    const clouds = mode !== 'fleet';
    const share = mode === 'ground' ? 0.65 : 1;
    const noise = clouds ? createCloudNoise(gl) : null;
    cloudState.data = noise ? noise.data : null;
    cloudState.size = noise ? noise.size : 0;
    cloudState.texture = noise ? noise.target.texture : null;
    const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType });
    const shafts = clouds ? new LightShaftsEffect() : null;
    if (shafts) {
      shafts.uniforms.get('sunDir').value = env.lightDir;
      shafts.uniforms.get('sunColor').value = env.cloudLight;
    }
    const grade = new GradeEffect();
    if (!clouds) {
      grade.uniforms.get('amount').value = 0.08;
      grade.uniforms.get('tint').value.set(1, 1, 1.05);
    } else {
      grade.uniforms.get('amount').value = 0.0;
      grade.uniforms.get('contrast').value = 1.05;
    }

    const history = new CameraHistory();
    const cloudPass = clouds ? new CloudPass(camera, noise.target.texture, history, quality().clouds * share) : null;
    const motionBlur = new MotionBlurPass(camera, history);
    motionBlur.enabled = false;
    const exposure = clouds ? new ExposureEffect() : null;
    const meter = clouds ? new MeterPass(exposure) : null;
    const unsubscribe = onSettings(() => cloudPass?.setResolutionScale(quality().clouds * share));

    composer.addPass(new RenderPass(scene, camera));
    if (clouds) {
      composer.addPass(cloudPass);
      composer.addPass(new EffectPass(camera, shafts));
      composer.addPass(meter);
    }
    composer.addPass(new ParticlePass(camera, cloudPass));
    composer.addPass(motionBlur);
    const finish = [
      new BloomEffect({ mipmapBlur: true, intensity: clouds ? 0.3 : 0.4, luminanceThreshold: clouds ? 2.2 : 1.1, luminanceSmoothing: 0.3 }),
      exposure,
      new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
      grade,
      new VignetteEffect({ offset: 0.3, darkness: clouds ? 0.45 : 0.7 }),
      new EncodeEffect(),
    ];
    composer.addPass(new EffectPass(camera, ...finish.filter(Boolean)));
    composer.addPass(new EffectPass(camera, new SharpenEffect(0.3)));
    const outline = new SMAAEffect({ preset: SMAAPreset.HIGH, edgeDetectionMode: EdgeDetectionMode.DEPTH });
    outline.edgeDetectionMaterial.edgeDetectionThreshold = 0.02;
    composer.addPass(new EffectPass(camera, outline));
    const smooth = new SMAAEffect({ preset: SMAAPreset.HIGH });
    smooth.edgeDetectionMaterial.edgeDetectionThreshold = 0.05;
    composer.addPass(new EffectPass(camera, smooth, new DecodeEffect()));
    composer.setSize();

    composerRef.current = composer;
    shaftsRef.current = shafts;
    passesRef.current = { history, motionBlur, exposure, meter };

    return () => {
      unsubscribe();
      composer.dispose();
      if (noise) noise.target.dispose();
      cloudState.data = null;
      cloudState.texture = null;
      composerRef.current = null;
      shaftsRef.current = null;
      passesRef.current = null;
    };
  }, [gl, scene, camera, mode]);

  useEffect(() => {
    composerRef.current?.setSize(size.width, size.height);
  }, [size, dpr]);

  useFrame((_, delta) => {
    const composer = composerRef.current;
    const shafts = shaftsRef.current;
    const passes = passesRef.current;
    if (!composer || !passes) return;

    camera.updateMatrixWorld();
    passes.history.update(camera);
    passes.motionBlur.update({
      allowed: mode !== 'ground' && quality().motionBlur && !game.paused && !game.player.dead,
      delta,
      boost: game.player.boost,
      rush: (game.player.rush || 0) * (1 - 0.8 * game.player.zoom),
    });

    if (shafts) {
      const u = shafts.uniforms;
      camera.getWorldDirection(forward);
      const facing = forward.dot(env.lightDir);
      sunPos.copy(camera.position).addScaledVector(env.lightDir, 5000).project(camera);
      u.get('sunUv').value.set(sunPos.x * 0.5 + 0.5, sunPos.y * 0.5 + 0.5);
      u.get('strength').value = facing > 0 ? THREE.MathUtils.smoothstep(facing, 0.05, 0.45) * (1 - 0.85 * env.rain) * (1 + 0.6 * env.dusk) : 0;
      u.get('projInv').value.copy(camera.projectionMatrixInverse);
      u.get('camWorld').value.copy(camera.matrixWorld);
      const e = passes.exposure.uniforms;
      e.get('sunUv').value.set(sunPos.x * 0.5 + 0.5, sunPos.y * 0.5 + 0.5, facing);
      e.get('projInv').value.copy(camera.projectionMatrixInverse);
      e.get('camWorld').value.copy(camera.matrixWorld);
      passes.meter.sunUv.copy(e.get('sunUv').value);
    }

    composer.render(game.paused ? 0 : Math.min(delta, 0.1));
  }, 1);

  return null;
}
