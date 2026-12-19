import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useSternenpfadStore } from './store';

export const STERNENPFAD_FOG_HEX = '#141030';

function createSeededRng(initialSeed: number): () => number {
  let s = initialSeed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface SkyAndStarsProps {
  isMobile: boolean;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    float h = clamp(vWorldDir.y, -0.15, 1.0);
    vec3 horizon = vec3(0.078, 0.063, 0.188);   // #141030 (Fog match)
    vec3 midViolet = vec3(0.165, 0.115, 0.365); // Traumhaftes Violett
    vec3 zenith = vec3(0.032, 0.042, 0.135);    // Tiefes Nacht-Indigo

    vec3 col = mix(horizon, midViolet, smoothstep(-0.04, 0.32, h));
    col = mix(col, zenith, smoothstep(0.28, 0.88, h));

    // Zartes Milchstraßen-/Nebelband diagonal über den Nachthimmel
    float band = exp(-pow((vWorldDir.x * 0.55 - vWorldDir.y * 0.65 + 0.18) * 3.1, 2.0));
    vec2 uv = vWorldDir.xz * 2.6 + vec2(uTime * 0.005, -uTime * 0.003);
    float nebula = noise2(uv * 2.2) * 0.6 + noise2(uv * 4.7) * 0.4;
    vec3 nebulaTint = mix(vec3(0.26, 0.20, 0.52), vec3(0.16, 0.42, 0.58), nebula);
    col += nebulaTint * band * nebula * 0.34 * smoothstep(0.0, 0.3, h);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vColor = color;
    vTwinkle = 0.58 + 0.42 * sin(uTime * 1.45 + aPhase);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aScale * uPixelRatio * (115.0 / max(1.0, -mvPos.z)), 1.5, 9.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.02, d);
    float core = smoothstep(0.22, 0.0, d);
    vec3 glow = vColor * (0.65 + 1.15 * core) * vTwinkle;
    gl_FragColor = vec4(glow, soft * vTwinkle);
  }
`;

function createCrescentMoonTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.32;

    // Äußerer sanfter Mond-Halo
    const halo = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, size * 0.49);
    halo.addColorStop(0, 'rgba(218, 232, 255, 0.34)');
    halo.addColorStop(0.55, 'rgba(176, 165, 255, 0.10)');
    halo.addColorStop(1, 'rgba(176, 165, 255, 0.0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // Schmale Mondsichel auf Hilfscanvas ausschneiden
    const moonCanvas = document.createElement('canvas');
    moonCanvas.width = size;
    moonCanvas.height = size;
    const mctx = moonCanvas.getContext('2d');
    if (mctx) {
      mctx.fillStyle = '#f6f4ff';
      mctx.beginPath();
      mctx.arc(cx, cy, r, 0, Math.PI * 2);
      mctx.fill();

      mctx.globalCompositeOperation = 'destination-out';
      mctx.beginPath();
      mctx.arc(cx + r * 0.42, cy - r * 0.16, r * 0.88, 0, Math.PI * 2);
      mctx.fill();

      ctx.drawImage(moonCanvas, 0, 0);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function SkyAndStars({ isMobile }: SkyAndStarsProps) {
  const shootingStarNonce = useSternenpfadStore((s) => s.shootingStarNonce);
  const mode = useSternenpfadStore((s) => s.mode);

  const skyResources = useMemo(() => {
    const geometry = new THREE.SphereGeometry(68, 32, 24);
    const material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    return { geometry, material };
  }, []);

  const moonResources = useMemo(() => {
    const texture = createCrescentMoonTexture();
    const geometry = new THREE.PlaneGeometry(5.6, 5.6);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      fog: false,
      color: new THREE.Color(1.45, 1.4, 1.65),
    });
    return { texture, geometry, material };
  }, []);

  const starResources = useMemo(() => {
    const count = isMobile ? 360 : 560;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color('#eef2ff'),
      new THREE.Color('#ffdca8'),
      new THREE.Color('#b6e8ff'),
      new THREE.Color('#e0b3ff'),
    ];

    // Deterministische Pseudozufallszahlen für gleichbleibenden Sternenhimmel
    const rand = createSeededRng(4219);

    for (let i = 0; i < count; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(0.06 + rand() * 0.94);
      const radius = 36 + rand() * 22;

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi) + 1.5;
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta) - 4;

      const c = palette[Math.floor(rand() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      scales[i] = 0.7 + rand() * 1.9;
      phases[i] = rand() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      fog: false,
    });

    return { geometry, material };
  }, [isMobile]);

  const meteorResources = useMemo(() => {
    const headGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const headMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.2, 2.8),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });

    const tailGeo = new THREE.ConeGeometry(0.085, 3.1, 8, 1, true);
    tailGeo.translate(0, -1.55, 0);
    tailGeo.rotateX(Math.PI * 0.5);
    const tailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 1.85, 2.4),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });

    return { headGeo, headMat, tailGeo, tailMat };
  }, []);

  useEffect(() => {
    return () => {
      skyResources.geometry.dispose();
      skyResources.material.dispose();
      moonResources.geometry.dispose();
      moonResources.material.dispose();
      moonResources.texture.dispose();
      starResources.geometry.dispose();
      starResources.material.dispose();
      meteorResources.headGeo.dispose();
      meteorResources.headMat.dispose();
      meteorResources.tailGeo.dispose();
      meteorResources.tailMat.dispose();
    };
  }, [skyResources, moonResources, starResources, meteorResources]);

  const meteorGroupRef = useRef<THREE.Group>(null);
  const skyMatRef = useRef(skyResources.material);
  const starMatRef = useRef(starResources.material);
  const headMatRef = useRef(meteorResources.headMat);
  const tailMatRef = useRef(meteorResources.tailMat);
  const scratchRef = useRef({
    dir: new THREE.Vector3(),
    pos: new THREE.Vector3(),
  });
  const meteorFlightRef = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    start: THREE.Vector3;
    end: THREE.Vector3;
    lastNonce: number;
    nextAmbientTimer: number;
  }>({
    active: false,
    elapsed: 0,
    duration: 1.55,
    start: new THREE.Vector3(-8.5, 11.2, -13.5),
    end: new THREE.Vector3(8.5, 6.2, -9.8),
    lastNonce: 0,
    nextAmbientTimer: 9,
  });

  useEffect(() => {
    skyMatRef.current = skyResources.material;
    starMatRef.current = starResources.material;
    headMatRef.current = meteorResources.headMat;
    tailMatRef.current = meteorResources.tailMat;
  }, [skyResources, starResources, meteorResources]);

  useEffect(() => {
    if (shootingStarNonce > meteorFlightRef.current.lastNonce) {
      meteorFlightRef.current.lastNonce = shootingStarNonce;
      meteorFlightRef.current.active = true;
      meteorFlightRef.current.elapsed = 0;
      const flip = shootingStarNonce % 2 === 0 ? 1 : -1;
      meteorFlightRef.current.start.set(-8.8 * flip, 11.4, -13.5);
      meteorFlightRef.current.end.set(8.6 * flip, 6.3, -9.6);
    }
  }, [shootingStarNonce]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    skyMatRef.current.uniforms.uTime.value = t;
    starMatRef.current.uniforms.uTime.value = t;

    const flight = meteorFlightRef.current;
    if (!flight.active) {
      flight.nextAmbientTimer -= dt;
      if (flight.nextAmbientTimer <= 0) {
        flight.active = true;
        flight.elapsed = 0;
        flight.start.set(-8.2, 11.0, -13.2);
        flight.end.set(8.4, 6.4, -9.8);
        flight.nextAmbientTimer = mode === 'missing-you' ? 8.5 : 19.0;
      }
    }

    if (flight.active && meteorGroupRef.current) {
      flight.elapsed += dt;
      const progress = flight.elapsed / flight.duration;
      if (progress >= 1) {
        flight.active = false;
        headMatRef.current.opacity = 0;
        tailMatRef.current.opacity = 0;
      } else {
        const { dir, pos } = scratchRef.current;
        const eased = 1 - Math.pow(1 - progress, 2);
        pos.lerpVectors(flight.start, flight.end, eased);
        // Leichter Bogen über die Baumkrone
        pos.y += Math.sin(progress * Math.PI) * 1.15;
        meteorGroupRef.current.position.copy(pos);

        dir.subVectors(flight.end, flight.start).normalize();
        meteorGroupRef.current.lookAt(
          pos.x + dir.x,
          pos.y + dir.y,
          pos.z + dir.z,
        );

        const envelope = Math.sin(progress * Math.PI);
        headMatRef.current.opacity = envelope;
        tailMatRef.current.opacity = envelope * 0.85;
      }
    }
  });

  return (
    <group>
      <mesh
        geometry={skyResources.geometry}
        material={skyResources.material}
        frustumCulled={false}
      />

      {/* Schmale Mondsichel leicht links oberhalb der Baumkrone */}
      <mesh
        position={[-4.2, 9.8, -22]}
        geometry={moonResources.geometry}
        material={moonResources.material}
      />

      <points
        geometry={starResources.geometry}
        material={starResources.material}
        frustumCulled={false}
      />

      <group ref={meteorGroupRef}>
        <mesh
          geometry={meteorResources.headGeo}
          material={meteorResources.headMat}
        />
        <mesh
          geometry={meteorResources.tailGeo}
          material={meteorResources.tailMat}
        />
      </group>
    </group>
  );
}
