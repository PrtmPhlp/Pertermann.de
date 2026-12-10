'use client';

import { type SceneProps, createRandom } from './shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { BufferAttribute, BufferGeometry, type Points } from 'three';

const WIDTH = 6; // world units the text spans
const MAX_POINTS = 5200;

/** Draws the text on a hidden 2D canvas and returns points inside the glyphs. */
function sampleText(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 300;
  const context = canvas.getContext('2d');
  if (!context) return new Float32Array();

  context.fillStyle = '#000';
  context.font = '800 250px Inter, ui-sans-serif, system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 12);

  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const hits: number[] = [];
  for (let y = 0; y < canvas.height; y += 3) {
    for (let x = 0; x < canvas.width; x += 3) {
      if (data[(y * canvas.width + x) * 4 + 3] > 128) hits.push(x, y);
    }
  }

  // Thin out evenly if the glyphs produced more points than we want to draw.
  const total = hits.length / 2;
  const step = Math.max(1, total / MAX_POINTS);
  const count = Math.floor(total / step);
  const random = createRandom(404);
  const points = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const source = Math.floor(i * step) * 2;
    const scale = WIDTH / canvas.width;
    points[i * 3] = (hits[source] - canvas.width / 2) * scale;
    points[i * 3 + 1] = -(hits[source + 1] - canvas.height / 2) * scale;
    points[i * 3 + 2] = (random() - 0.5) * 0.25;
  }
  return points;
}

type Simulation = {
  homes: Float32Array;
  positions: Float32Array;
  velocities: Float32Array;
};

/**
 * Variant 1: thousands of points fly in and settle into "404". They dodge the
 * cursor and spring back.
 */
export default function Particles404({ color, still }: SceneProps) {
  const pointsRef = useRef<Points>(null);
  const simulation = useRef<Simulation | null>(null);
  const viewportWidth = useThree((three) => three.viewport.width);
  const scale = Math.min(1, viewportWidth / (WIDTH + 1));

  useEffect(() => {
    const points = pointsRef.current;
    if (!points) return;

    const homes = sampleText('404');
    const positions = new Float32Array(homes.length);
    const random = createRandom(7);
    for (let i = 0; i < homes.length; i += 3) {
      if (still) {
        positions.set(homes.subarray(i, i + 3), i);
      } else {
        // Start scattered on a wide shell, then fly home.
        const angle = random() * Math.PI * 2;
        const radius = 5 + random() * 6;
        positions[i] = Math.cos(angle) * radius;
        positions[i + 1] = (random() - 0.5) * 9;
        positions[i + 2] = Math.sin(angle) * radius;
      }
    }
    simulation.current = {
      homes,
      positions,
      velocities: new Float32Array(homes.length),
    };

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    points.geometry = geometry;
    return () => geometry.dispose();
  }, [still]);

  useFrame((three, delta) => {
    const sim = simulation.current;
    const points = pointsRef.current;
    if (!sim || !points || still) return;

    const { homes, positions, velocities } = sim;
    const step = Math.min(delta, 0.05) * 60;
    const time = three.clock.elapsedTime;
    // Cursor in the same space as the points (they live on the z = 0 plane).
    const cursorX = (three.pointer.x * three.viewport.width) / 2 / scale;
    const cursorY = (three.pointer.y * three.viewport.height) / 2 / scale;
    const reach = 0.9;
    // The pointer rests at the exact centre until the mouse first moves.
    const hovering = three.pointer.x !== 0 || three.pointer.y !== 0;

    for (let i = 0; i < homes.length; i += 3) {
      const wobble = Math.sin(time * 1.3 + i) * 0.012;
      let forceX = (homes[i] - positions[i]) * 0.035;
      let forceY = (homes[i + 1] + wobble - positions[i + 1]) * 0.035;
      const forceZ = (homes[i + 2] - positions[i + 2]) * 0.035;

      const dx = positions[i] - cursorX;
      const dy = positions[i + 1] - cursorY;
      const distance = Math.hypot(dx, dy);
      if (hovering && distance < reach && distance > 0.0001) {
        const push = ((reach - distance) / reach) ** 2 * 0.09;
        forceX += (dx / distance) * push;
        forceY += (dy / distance) * push;
      }

      velocities[i] = (velocities[i] + forceX * step) * 0.86;
      velocities[i + 1] = (velocities[i + 1] + forceY * step) * 0.86;
      velocities[i + 2] = (velocities[i + 2] + forceZ * step) * 0.86;
      positions[i] += velocities[i] * step;
      positions[i + 1] += velocities[i + 1] * step;
      positions[i + 2] += velocities[i + 2] * step;
    }
    points.geometry.attributes.position.needsUpdate = true;
    // A slow sway so the depth of the cloud is visible.
    points.rotation.y = Math.sin(time * 0.4) * 0.18 + three.pointer.x * 0.12;
    points.rotation.x = -three.pointer.y * 0.08;
  });

  return (
    <points ref={pointsRef} scale={scale}>
      <pointsMaterial
        color={color}
        opacity={0.9}
        size={0.034}
        sizeAttenuation
        transparent
      />
    </points>
  );
}
