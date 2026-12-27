/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { getCelestialSkySnapshot } from './celestialCatalog';
import { weatherRuntimeState } from './WeatherAtmosphere';

// Morgen-Horizont (atmosphereCatalog), Paket B vertieft.
export const SKY_HORIZON_HEX = '#c9e2d8';

export function SkyDome({ detail = 1 }: { detail?: number }) {
  const targetRef = useMemo(() => createAtmosphereFrameState(), []);

  const skyMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color('#8ec1e2') },
        uMidSkyColor: { value: new THREE.Color('#c2e0ec') },
        uHorizonColor: { value: new THREE.Color(SKY_HORIZON_HEX) },
        uGroundHazeColor: { value: new THREE.Color('#bdd6c6') },
        uSunDirection: { value: new THREE.Vector3(14, 20, 12).normalize() },
        uSunGlowColor: { value: new THREE.Color('#fff5dc') },
        uStarIntensity: { value: 0.0 },
        uMoonPhase: { value: 0.39 },
        uAuroraStrength: { value: 0.0 },
        uCloudCover: { value: 0.22 },
        uStormFactor: { value: 0.0 },
        uSiderealAngle: { value: 0.0 },
        uTime: { value: 0.0 },
        uDetail: { value: 1 },
        // Himmels-Charakter je Welt (areaLightIdentity via Frame).
        uCloudScale: { value: 1 },
        uStarDensity: { value: 1 },
        uAuroraHue: { value: 0 },
        uHorizonGlow: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundHazeColor;
        uniform vec3 uSunDirection;
        uniform vec3 uSunGlowColor;
        uniform float uStarIntensity;
        uniform float uMoonPhase;
        uniform float uAuroraStrength;
        uniform float uCloudCover;
        uniform float uStormFactor;
        uniform float uSiderealAngle;
        uniform float uTime;
        uniform float uDetail;
        uniform float uCloudScale;
        uniform float uStarDensity;
        uniform float uAuroraHue;
        uniform float uHorizonGlow;

        varying vec3 vWorldDir;

        float hash31(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        vec3 hash33(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.xxy + p.yxx) * p.zyx);
        }

        float noise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = hash31(i);
          float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
          float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
          float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
          float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
          float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
          float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
          float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);
          float nxy0 = mix(nx00, nx10, f.y);
          float nxy1 = mix(nx01, nx11, f.y);
          return mix(nxy0, nxy1, f.z);
        }

        float fbm3(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise3(p);
            p = p * 2.06 + vec3(1.7, -1.3, 0.9);
            a *= 0.5;
          }
          return v;
        }

        vec3 rotateAroundAxis(vec3 v, vec3 axis, float angle) {
          float c = cos(angle);
          float s = sin(angle);
          return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
        }

        // Projects any 3D celestial direction onto its dominant cube face (zero zenith pinching!)
        void projectCubeFace(vec3 d, out float faceId, out vec2 uv) {
          vec3 a = abs(d);
          if (a.x >= a.y && a.x >= a.z) {
            faceId = d.x >= 0.0 ? 0.0 : 1.0;
            uv = d.yz / max(0.0001, a.x);
          } else if (a.y >= a.z) {
            faceId = d.y >= 0.0 ? 2.0 : 3.0;
            uv = d.xz / max(0.0001, a.y);
          } else {
            faceId = d.z >= 0.0 ? 4.0 : 5.0;
            uv = d.xy / max(0.0001, a.z);
          }
        }

        // Planckian blackbody-inspired star spectral color
        vec3 starSpectralColor(float tempSeed) {
          if (tempSeed < 0.22) {
            // Hot O/B blue-white star
            return mix(vec3(0.68, 0.83, 1.0), vec3(0.84, 0.91, 1.0), tempSeed / 0.22);
          } else if (tempSeed < 0.62) {
            // A/F crisp pure white
            return mix(vec3(0.92, 0.96, 1.0), vec3(1.0, 0.99, 0.95), (tempSeed - 0.22) / 0.40);
          } else if (tempSeed < 0.86) {
            // G warm ivory-gold
            return mix(vec3(1.0, 0.95, 0.83), vec3(1.0, 0.88, 0.72), (tempSeed - 0.62) / 0.24);
          }
          // K/M warm amber giant
          return mix(vec3(1.0, 0.84, 0.66), vec3(1.0, 0.74, 0.56), (tempSeed - 0.86) / 0.14);
        }

        // Evaluates one cube-mapped 3D star layer with irregular atmospheric scintillation
        vec3 sampleStarLayer(
          vec3 cDir,
          float gridScale,
          float keepThreshold,
          float radiusScale,
          float layerSeed,
          float horizonElevation,
          float time
        ) {
          float faceId;
          vec2 faceUv;
          projectCubeFace(cDir, faceId, faceUv);

          vec2 scaled = faceUv * gridScale;
          vec2 cell = floor(scaled);
          vec2 gv = fract(scaled) - 0.5;

          vec3 rnd = hash33(vec3(cell, faceId * 19.7 + layerSeed));
          if (rnd.x < keepThreshold) return vec3(0.0);

          // Keep jitter strictly inside [-0.27, 0.27] so stars never clip cell boundaries
          vec2 offset = (rnd.yz - 0.5) * 0.54;
          vec2 dVec = gv - offset;
          float d = length(dVec);

          // Power-law star luminosity distribution (few bright, many faint)
          float rawMag = fract(rnd.x * 37.9 + rnd.y * 13.1);
          float mag = pow(rawMag, 2.45);
          float coreRadius = (0.045 + 0.11 * mag) * radiusScale;

          // Smooth Gaussian + core pinpoint falloff (zero hard flat circles)
          float pinpoint = exp(-(d * d) / max(0.00004, coreRadius * coreRadius * 0.18));
          float halo = exp(-d / max(0.004, coreRadius * 0.62)) * (0.14 + 0.28 * mag);
          float lum = pinpoint + halo;

          // Subtle diffraction cross only on rare 1st-magnitude stars
          if (mag > 0.78) {
            float spikeX = exp(-abs(dVec.x) * 85.0) * exp(-abs(dVec.y) * 14.0);
            float spikeY = exp(-abs(dVec.y) * 85.0) * exp(-abs(dVec.x) * 14.0);
            lum += (spikeX + spikeY) * 0.26 * (mag - 0.78) * 4.5;
          }

          // Irregular multi-frequency atmospheric scintillation (stronger near horizon)
          float airmass = mix(1.0, 0.32, smoothstep(0.04, 0.58, horizonElevation));
          float f1 = 1.1 + rnd.y * 2.1;
          float f2 = 2.7 + rnd.z * 3.4;
          float p1 = rnd.x * 62.83;
          float p2 = rnd.z * 41.2;
          float irreg = sin(time * f1 + p1) * 0.6 + sin(time * f2 + p2) * 0.4;
          float twinkle = 1.0 + irreg * (0.09 + 0.18 * airmass) * (0.45 + 0.55 * rawMag);

          float tempSeed = fract(rnd.y * 19.3 + rnd.z * 7.7);
          vec3 col = starSpectralColor(tempSeed);
          return col * lum * twinkle * (0.34 + 1.08 * mag);
        }

        // Evaluates a single shooting star along a 3D sky arc
        float sampleMeteorArc(vec3 dir, vec3 arcStart, vec3 arcEnd, float progress, float widthRad) {
          vec3 segStart = normalize(mix(arcStart, arcEnd, max(0.0, progress - 0.24)));
          vec3 segEnd = normalize(mix(arcStart, arcEnd, min(1.0, progress)));
          vec3 chord = segEnd - segStart;
          float chordLenSq = max(0.00001, dot(chord, chord));
          float proj = clamp(dot(dir - segStart, chord) / chordLenSq, 0.0, 1.0);
          vec3 closest = normalize(mix(segStart, segEnd, proj));
          float angDist = acos(clamp(dot(dir, closest), -1.0, 1.0));
          float env = sin(clamp(progress, 0.0, 1.0) * 3.14159265);
          float tailFade = pow(proj, 2.1);
          float core = exp(-pow(angDist / widthRad, 2.0));
          float headGlow = exp(-pow(acos(clamp(dot(dir, segEnd), -1.0, 1.0)) / (widthRad * 2.6), 2.0)) * 0.65;
          return (core * tailFade + headGlow) * env;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 sunDir = normalize(uSunDirection);
          float moonWeightEarly = smoothstep(0.22, 0.85, uStarIntensity);

          // 1. Atmospheric Horizon-to-Zenith Sky Gradient
          vec3 skyColor;
          if (h >= 0.0) {
            float lowScatter = smoothstep(0.0, 0.16, h);
            float midMix = smoothstep(0.04, 0.34, h);
            float zenithMix = smoothstep(0.20, 0.86, h);
            skyColor = mix(uHorizonColor, uMidSkyColor, midMix);
            skyColor = mix(skyColor, uZenithColor, zenithMix);
            // Subtle warm/cool horizon airglow scatter band
            skyColor = mix(uHorizonColor * 1.02, skyColor, lowScatter);
          } else {
            // Unter dem Horizont kein flaches Dunstblatt: stetig
            // dunkler Richtung Bodennebel, damit die Terrainkante
            // (Fog = Horizontfarbe) ohne helle Naht in den Himmel läuft.
            float belowMix = smoothstep(0.0, -0.18, h);
            skyColor = mix(uHorizonColor, uGroundHazeColor, belowMix);
            skyColor *= 1.0 + h * 0.45;
          }

          // 1b. Azimutale Atmosphären-Streuung: Vorher war der
          // Horizont in alle Richtungen gleich gefärbt (einförmiger
          // Himmel, abrupter Übergang zur Kulisse). Jetzt: warme
          // Vorwärtsstreuung um den Sonnenazimut (stärkste bei
          // tiefem Sonnenstand), gegenüber Erdschatten-Band plus
          // rosa Venusgürtel darüber – räumliche Tiefe statt
          // rotationssymmetrischem Verlauf.
          {
            vec2 dirAz = dir.xz / max(0.0001, length(dir.xz));
            vec2 sunAz = sunDir.xz / max(0.0001, length(sunDir.xz));
            float azim = dot(dirAz, sunAz);
            float lowSun = smoothstep(0.55, 0.06, sunDir.y) * (1.0 - moonWeightEarly);
            float scatterVis = (1.0 - uStormFactor * 0.7) * (1.0 - uCloudCover * 0.4);
            float horizonBand = exp(-abs(h) * 5.0);
            float forwardLobe = pow(max(azim, 0.0), 3.0) * horizonBand;
            float forwardStrength =
              (0.1 + 0.34 * lowSun) * uHorizonGlow * scatterVis;
            skyColor = mix(skyColor, uSunGlowColor, clamp(forwardLobe * forwardStrength, 0.0, 0.55));
            float antiLobe = pow(max(-azim, 0.0), 2.5);
            float earthShadow = antiLobe * exp(-max(h, 0.0) * 14.0) * lowSun * scatterVis;
            skyColor = mix(skyColor, vec3(0.32, 0.40, 0.55), earthShadow * 0.38);
            float venusBelt = antiLobe * exp(-pow((h - 0.13) * 7.0, 2.0)) * lowSun * scatterVis;
            skyColor = mix(skyColor, vec3(0.94, 0.60, 0.56), venusBelt * 0.22);
          }

          // 2. Pre-evaluate Layered Procedural Clouds (High Cirrus + Billowy Cumulus)
          // Done before celestial stars/moon so dense cloud banks physically occlude the night sky.
          float cloudAlpha = 0.0;
          vec3 cloudFinalCol = vec3(0.95);
          float sunDot = max(dot(dir, sunDir), 0.0);
          float moonWeight = moonWeightEarly;

          if (h > 0.005) {
            // Curved perspective sky-dome projection avoids zenith pinching
            float horizonFade = smoothstep(0.008, 0.14, h);
            vec2 domeUv = dir.xz / (h + 0.17) * uCloudScale;

            // High wispy cirrus ribbons
            vec2 cirrusDrift = vec2(uTime * 0.0085, uTime * 0.0032);
            vec2 cirrusUv = domeUv * vec2(0.55, 0.95) + cirrusDrift;
            float cirrusWarp = fbm3(vec3(cirrusUv * 0.65, 2.3));
            float cirrusRaw = fbm3(vec3(cirrusUv + vec2(cirrusWarp * 0.85, -cirrusWarp * 0.4), uTime * 0.002));
            float cirrusThresh = mix(0.64, 0.38, uCloudCover);
            float cirrusDensity = smoothstep(cirrusThresh, cirrusThresh + 0.24, cirrusRaw) * 0.42 * horizonFade;

            // Main mid-altitude volumetric-lit cumulus & stratocumulus layer
            vec2 cumDrift = vec2(uTime * 0.017, -uTime * 0.006);
            vec2 cumUv = domeUv * 0.92 + cumDrift;
            float cumMacro = fbm3(vec3(cumUv * 0.58 + vec2(3.1, -1.7), 1.4));
            float cumDetail = cumMacro;
            if (uDetail > 0.25) {
              cumDetail = fbm3(vec3(cumUv * 1.48 - vec2(uTime * 0.006, 0.0), 4.7));
            }
            float cumShape = cumMacro * 0.68 + cumDetail * 0.32;
            float cumThresh = mix(0.69, 0.27, clamp(uCloudCover, 0.0, 1.0));
            float cumRaw = smoothstep(cumThresh, cumThresh + 0.24, cumShape);
            // Soft puffy billowing profile
            float cumDensity = pow(cumRaw, 0.88) * mix(0.68, 0.96, uCloudCover) * horizonFade;

            // Pseudo-3D directional self-shadowing along sun/moon vector
            vec2 sunStepUv = sunDir.xz * 0.095;
            float cumSunSample = cumShape;
            if (uDetail > 0.25) {
              cumSunSample = fbm3(vec3((cumUv + sunStepUv) * 0.58 + vec2(3.1, -1.7), 1.4)) * 0.68
                + fbm3(vec3((cumUv + sunStepUv) * 1.48 - vec2(uTime * 0.006, 0.0), 4.7)) * 0.32;
            }
            float sunlitTop = smoothstep(cumThresh - 0.04, cumThresh + 0.32, cumShape - (cumSunSample - cumShape) * 1.65);

            // Cloud color palette modulated by time-of-day sky & storm mood
            float silverLining = pow(sunDot, 5.5) * (1.0 - cumRaw * 0.45);
            // Wolkenweiß bleibt unter der Bloom-Schwelle (1,15):
            // sonnenbeschienene Wolken sind keine Leuchtquelle.
            // Tiefstehende Sonne färbt Wolkenoberseiten warm und
            // Unterseiten mauve-rosa (vorher festes Wolkenweiß auch
            // im Abendlicht – falsche Lichtfarbe).
            float cloudLowSun = smoothstep(0.5, 0.05, sunDir.y) * (1.0 - moonWeight);
            vec3 dayLit = mix(vec3(0.92, 0.93, 0.95), uSunGlowColor, 0.45 + cloudLowSun * 0.4);
            vec3 nightLit = mix(uMidSkyColor * 1.55, vec3(0.70, 0.80, 0.96), 0.48);
            vec3 cloudLitCol = mix(dayLit, nightLit, moonWeight);
            cloudLitCol += uSunGlowColor * silverLining * mix(0.28, 0.18, moonWeight);

            vec3 dayShadow = mix(uMidSkyColor * 0.82, uHorizonColor * 0.92, 0.45);
            dayShadow = mix(dayShadow, vec3(0.56, 0.43, 0.50), cloudLowSun * 0.45);
            vec3 nightShadow = uZenithColor * 0.72;
            vec3 cloudShadowCol = mix(dayShadow, nightShadow, moonWeight);

            // Storm/rain clouds deepen toward moody slate tones
            vec3 stormShadow = mix(vec3(0.22, 0.26, 0.33), vec3(0.11, 0.14, 0.20), moonWeight);
            vec3 stormLit = mix(vec3(0.48, 0.53, 0.60), vec3(0.24, 0.30, 0.40), moonWeight);
            cloudShadowCol = mix(cloudShadowCol, stormShadow, uStormFactor);
            cloudLitCol = mix(cloudLitCol, stormLit, uStormFactor * 0.85);

            vec3 cumColor = mix(cloudShadowCol, cloudLitCol, clamp(sunlitTop * 0.78 + 0.22 * (1.0 - cumRaw), 0.0, 1.0));
            vec3 cirrusColor = mix(cloudLitCol, uSunGlowColor, 0.32);

            // Dritte Schicht: Altocumulus („Schäfchenwolken") in
            // mittlerer Höhe, eigener Maßstab/Drift – räumliche
            // Tiefe zwischen Cirrus und Cumulus statt zwei Ebenen.
            float altoDensity = 0.0;
            vec3 altoColor = cumColor;
            if (uDetail > 0.25) {
              vec2 altoUv = domeUv * 2.35 + vec2(uTime * 0.011, uTime * 0.004);
              float altoRaw = fbm3(vec3(altoUv, 7.9));
              float altoBand = smoothstep(0.52, 0.66, altoRaw)
                * (1.0 - smoothstep(0.72, 0.86, altoRaw));
              altoDensity = altoBand * 0.3 * horizonFade
                * clamp(uCloudCover * 1.6, 0.0, 1.0);
              altoColor = mix(cloudShadowCol, cloudLitCol, 0.62);
            }

            cloudAlpha = clamp(
              cumDensity
                + cirrusDensity * (1.0 - cumDensity * 0.85)
                + altoDensity * (1.0 - cumDensity * 0.9),
              0.0, 0.97);
            float cumWeight = cumDensity / max(0.0001, cumDensity + cirrusDensity * 0.65 + altoDensity * 0.5);
            cloudFinalCol = mix(mix(cirrusColor, altoColor, 0.55), cumColor, cumWeight);
          }

          // Physical optical transmittance through cloud banks (0 = fully opaque cloud, 1 = clear sky)
          float skyCloudTransmit = 1.0 - smoothstep(0.10, 0.80, cloudAlpha);

          // 3. Solar Glow or Realistic Phased Cratered Moon (dimmed behind thick clouds)
          float haloIntensity = mix(
            pow(sunDot, 8.0) * 0.24 + pow(sunDot, 64.0) * 0.36,
            pow(sunDot, 14.0) * 0.16 + pow(sunDot, 90.0) * 0.26,
            moonWeight
          );
          skyColor = mix(skyColor, uSunGlowColor, clamp(haloIntensity * mix(0.32, 1.0, skyCloudTransmit), 0.0, 0.72));
          // Enge Korona direkt an der Sonnenscheibe (tagsüber).
          skyColor += uSunGlowColor * pow(sunDot, 320.0) * 0.35
            * (1.0 - moonWeight) * skyCloudTransmit;

          float discAngle = acos(clamp(sunDot, -1.0, 1.0));
          float discRadius = mix(0.025, 0.036, moonWeight);
          float discMask = smoothstep(discRadius + 0.004, discRadius - 0.0025, discAngle) * skyCloudTransmit;

          if (discMask > 0.001) {
            // Lokales Koordinatensystem auf der Scheibe (Sonne + Mond).
            vec3 worldUpRef = abs(sunDir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
            vec3 discRight = normalize(cross(worldUpRef, sunDir));
            vec3 discUp = normalize(cross(sunDir, discRight));
            vec2 mUv = vec2(dot(dir, discRight), dot(dir, discUp)) / discRadius;
            float r2 = dot(mUv, mUv);
            if (r2 < 1.02) {
              float limb = sqrt(max(0.0, 1.0 - min(0.999, r2)));
              // Sonnenscheibe knapp über der Bloom-Schwelle, mit
              // Randverdunkelung (Limb Darkening) statt flacher Scheibe.
              vec3 dayCol = uSunGlowColor * 1.22 * (0.84 + 0.26 * limb);
              vec3 finalDisc = dayCol;
              if (moonWeight > 0.1) {
                vec3 mNorm = normalize(vec3(mUv, max(0.03, limb)));

                // Mare-Karte: benannte Basalt-Ebenen an festen
                // Positionen (Oceanus Procellarum, Imbrium,
                // Serenitatis, Tranquillitatis, Fecunditatis,
                // Nubium, Humorum, Crisium) statt generischem
                // Rauschen – wiedererkennbares Mondgesicht.
                float mare = 0.0;
                mare = max(mare, smoothstep(0.46, 0.20, length(mUv - vec2(-0.55, 0.05))));
                mare = max(mare, smoothstep(0.34, 0.16, length(mUv - vec2(-0.38, 0.48))));
                mare = max(mare, smoothstep(0.28, 0.13, length(mUv - vec2(0.28, 0.42))));
                mare = max(mare, smoothstep(0.34, 0.16, length(mUv - vec2(0.42, 0.12))));
                mare = max(mare, smoothstep(0.26, 0.12, length(mUv - vec2(0.62, -0.18))));
                mare = max(mare, smoothstep(0.28, 0.13, length(mUv - vec2(-0.18, -0.42))));
                mare = max(mare, smoothstep(0.20, 0.09, length(mUv - vec2(-0.48, -0.38))));
                mare = max(mare, smoothstep(0.19, 0.08, length(mUv - vec2(0.78, 0.38))));
                float mariaNoise = fbm3(mNorm * 3.1 + vec3(1.2, -0.4, 2.1));
                float mareMask = clamp(mare * (0.72 + mariaNoise * 0.5), 0.0, 1.0);
                float craterDetail = fbm3(mNorm * 9.5 + vec3(-2.3, 1.4, 0.6));
                float craterPits = smoothstep(0.70, 0.88, noise3(mNorm * 17.0));
                float ejecta = smoothstep(0.84, 0.97, noise3(mNorm * 9.0 + vec3(5.0)));
                vec3 highland = vec3(0.92, 0.94, 0.98) * (0.86 + craterDetail * 0.24);
                vec3 basalt = vec3(0.36, 0.40, 0.48) * (0.9 + craterDetail * 0.18);
                vec3 regolith = mix(highland, basalt, mareMask);
                regolith *= 1.0 - craterPits * 0.16;
                regolith += ejecta * 0.12;

                // Terminator schärfer als früher (weiche 0,24-Breite
                // ließ den Mond matschig wirken), Erdlicht bläulich
                // auf der Schattenseite.
                float phaseAng = uMoonPhase * 6.2831853;
                vec3 phaseLight = normalize(vec3(sin(phaseAng), 0.16, -cos(phaseAng)));
                float ndotl = dot(mNorm, phaseLight);
                float sunlit = smoothstep(-0.04, 0.10, ndotl);
                float limbDark = pow(max(0.0, mNorm.z), 0.28);
                vec3 earthshine = vec3(0.10, 0.14, 0.23) * regolith * limbDark;
                vec3 moonLit = regolith * 1.08 * sunlit * limbDark + earthshine * (1.0 - sunlit);
                vec3 moonSkyBlend = mix(skyColor * 0.88, moonLit, sunlit * 0.94 + 0.30);
                finalDisc = mix(dayCol, moonSkyBlend, moonWeight);
              }
              skyColor = mix(skyColor, finalDisc, discMask);
            }
          }

          // 4. Deep Night Sky: Sidereal Stars, Milky Way, Dust Rifts, Nebulae, Auroras & Meteors
          // Attenuated physically by skyCloudTransmit so dense clouds block stars cleanly
          if (uStarIntensity > 0.01 && h > 0.0 && skyCloudTransmit > 0.01) {
            float skyVis = smoothstep(0.0, 0.20, h) * skyCloudTransmit;
            float highSkyVis = smoothstep(0.06, 0.36, h) * skyCloudTransmit;

            // Slow celestial rotation around tilted celestial pole
            vec3 celPole = normalize(vec3(0.18, 0.92, -0.35));
            vec3 cDir = rotateAroundAxis(dir, celPole, uSiderealAngle);

            // Deep night contrast darkening between stars (preserves horizon scattering)
            float zenithDarkness = smoothstep(0.10, 0.72, h);
            skyColor *= mix(1.0, 0.74, zenithDarkness * uStarIntensity * 0.8);

            // Realistic Milky Way Galactic Plane + Dark Interstellar Dust Rifts + Cosmic Nebulae
            vec3 galPole = normalize(vec3(0.46, 0.54, -0.70));
            float galLat = dot(cDir, galPole);
            float warp = (fbm3(cDir * 3.4) - 0.5) * 0.16;
            float galPlane = exp(-pow((galLat + warp) * 3.4, 2.0));
            float galCoreBoost = smoothstep(-0.3, 0.8, cDir.x * 0.5 - cDir.z * 0.6);

            // Dark interstellar dust lanes bifurcating the Milky Way
            float dustNoise = fbm3(cDir * 7.2 + vec3(3.1, -1.7, 2.4));
            float dustLane = exp(-pow((galLat + (dustNoise - 0.5) * 0.09) * 14.0, 2.0));
            float fineClouds = fbm3(cDir * 5.2 + vec3(-1.4, 2.2, 0.7));

            float milkyStructure = galPlane * (0.45 + 0.75 * fineClouds) * (1.0 - dustLane * 0.68);

            // Subtle cosmic emission nebulae along the galactic band
            float nebA = smoothstep(0.54, 0.78, fbm3(cDir * 4.1 + vec3(5.2, 0.8, -2.1))) * galPlane;
            float nebB = smoothstep(0.56, 0.80, fbm3(cDir * 4.8 + vec3(-3.4, 2.9, 4.1))) * galPlane;

            vec3 milkyGlow = vec3(0.15, 0.22, 0.38) * milkyStructure * (0.8 + 0.5 * galCoreBoost);
            vec3 nebulaCol = vec3(0.28, 0.20, 0.44) * nebA * 0.55 + vec3(0.14, 0.30, 0.38) * nebB * 0.48;
            skyColor += (milkyGlow + nebulaCol) * highSkyVis * uStarIntensity * 0.42;

            // Dim stars slightly right behind thick galactic dust lanes & around bright moon glare
            float dustAtten = 1.0 - dustLane * galPlane * 0.42;
            float moonGlareMask = 1.0 - smoothstep(0.03, 0.14, discAngle) * moonWeight * 0.72;

            // Layer 1: Primary 1st/2nd magnitude navigation & constellation stars (rotated basis A)
            vec3 cDirA = rotateAroundAxis(cDir, normalize(vec3(0.3, 0.8, 0.5)), 0.41);
            vec3 stars1 = sampleStarLayer(cDirA, 15.0, clamp(0.945 - (uStarDensity - 1.0) * 0.025, 0.88, 0.97), 1.05, 3.1, h, uTime);
            skyColor += stars1 * skyVis * uStarIntensity * moonGlareMask * 1.12;

            // Layer 2: Mid-brightness field stars (rotated basis B)
            vec3 cDirB = rotateAroundAxis(cDir, normalize(vec3(-0.6, 0.7, 0.35)), 1.08);
            vec3 stars2 = sampleStarLayer(cDirB, 28.0, clamp(0.918 - (uStarDensity - 1.0) * 0.035, 0.84, 0.96), 0.92, 17.7, h, uTime);
            skyColor += stars2 * skyVis * uStarIntensity * moonGlareMask * dustAtten * 0.74;

            // Layer 3+4 nur bei vollem Detail (Mobil spart die Samples,
            // bekommt aber Wolken-Detail über uDetail 0,5)
            if (uDetail > 0.75) {
            // Layer 3: Rich background stars (rotated basis C)
            vec3 cDirC = rotateAroundAxis(cDir, normalize(vec3(0.25, -0.5, 0.82)), 2.19);
            vec3 stars3 = sampleStarLayer(cDirC, 46.0, clamp(0.885 - (uStarDensity - 1.0) * 0.04, 0.80, 0.95), 0.78, 39.4, h, uTime);
            skyColor += stars3 * highSkyVis * uStarIntensity * moonGlareMask * dustAtten * 0.46;

            // Layer 4: Dense Milky Way micro-stardust concentrated strongly inside galactic plane
            vec3 starsMW = sampleStarLayer(cDir, 76.0, 0.82, 0.68, 71.9, h, uTime);
            float mwBoost = 0.16 + milkyStructure * 1.15;
            skyColor += starsMW * highSkyVis * uStarIntensity * moonGlareMask * dustAtten * mwBoost * 0.38;
            }

            // Subtle Atmospheric Polarlichter (Aurora Borealis) in Northern/Mid Sky
            if (uAuroraStrength > 0.01 && h > 0.08 && h < 0.78) {
              float aurBand = smoothstep(0.10, 0.28, h) * (1.0 - smoothstep(0.45, 0.76, h));
              float northMask = smoothstep(0.48, -0.35, dir.z);
              float curtainCoord = dir.x * 3.8 + sin(dir.z * 2.5 + uTime * 0.16) * 0.65;
              float foldA = sin(curtainCoord * 2.4 + uTime * 0.22 + fbm3(dir * 3.2 + uTime * 0.05) * 4.5);
              float foldB = sin(curtainCoord * 5.1 - uTime * 0.14 + dir.y * 1.8);
              float curtain = smoothstep(0.15, 0.92, foldA * 0.6 + foldB * 0.4);
              float rayStriations = 0.65 + 0.35 * sin(dir.x * 26.0 + uTime * 0.4 + foldA * 3.0);
              float aurAlpha = curtain * rayStriations * aurBand * northMask * uAuroraStrength * skyCloudTransmit;
              // Farbton je Welt: türkis (Bachtal/Grotte) bis
              // violett (Sternengarten).
              vec3 aurLow = mix(vec3(0.22, 0.88, 0.68), vec3(0.16, 0.82, 0.78), clamp(-uAuroraHue, 0.0, 1.0));
              aurLow = mix(aurLow, vec3(0.42, 0.72, 0.72), clamp(uAuroraHue, 0.0, 1.0) * 0.6);
              vec3 aurHigh = mix(vec3(0.48, 0.36, 0.92), vec3(0.66, 0.30, 0.95), clamp(uAuroraHue, 0.0, 1.0));
              vec3 aurCol = mix(aurLow, aurHigh, smoothstep(0.18, 0.56, h));
              skyColor += aurCol * aurAlpha * 0.32;
            }

            // Sporadic Shooting Stars + Periodic Meteor Shower Arcs
            float cycle1 = floor(uTime / 16.0);
            float frac1 = fract(uTime / 16.0);
            if (frac1 < 0.075) {
              float p = frac1 / 0.075;
              vec3 mRnd = hash33(vec3(cycle1, 3.7, 9.1));
              vec3 startD = normalize(vec3((mRnd.x - 0.5) * 1.4, 0.38 + mRnd.y * 0.48, (mRnd.z - 0.5) * 1.4));
              vec3 tangent = normalize(cross(startD, vec3(0.15, 0.95, 0.25)));
              vec3 endD = normalize(startD + tangent * 0.48 + vec3(0.0, -0.24, 0.0));
              float streak = sampleMeteorArc(dir, startD, endD, p, 0.0024);
              skyColor += vec3(0.95, 0.98, 1.15) * streak * skyVis * uStarIntensity * 1.65;
            }

            float showerFrac = fract((uTime + 18.0) / 95.0);
            if (showerFrac < 0.16) {
              float showerSub = fract(showerFrac * 24.0);
              float showerIdx = floor(showerFrac * 24.0);
              if (showerSub < 0.55) {
                float sp = showerSub / 0.55;
                vec3 sRnd = hash33(vec3(showerIdx, 14.3, floor((uTime + 18.0) / 95.0)));
                vec3 radiant = normalize(vec3(-0.35, 0.68, -0.58));
                vec3 spread = normalize(vec3(sRnd.x - 0.5, (sRnd.y - 0.5) * 0.5, sRnd.z - 0.5));
                vec3 mStart = normalize(radiant + spread * 0.26);
                vec3 mEnd = normalize(mStart + spread * 0.44 + vec3(0.18, -0.28, 0.12));
                float sStreak = sampleMeteorArc(dir, mStart, mEnd, sp, 0.0020);
                skyColor += vec3(0.88, 0.96, 1.14) * sStreak * skyVis * uStarIntensity * 1.45;
              }
            }
          }

          // 5. Composite Cloud Layers cleanly OVER stars, Milky Way & celestial sky
          if (cloudAlpha > 0.002) {
            skyColor = mix(skyColor, cloudFinalCol, cloudAlpha);
          }

          // 1-LSB-Dither gegen Farbbänder in den weichen Verläufen.
          skyColor += (hash31(dir * 913.7) - 0.5) / 255.0;
          gl_FragColor = vec4(skyColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }, []);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const blend = Math.min(1, delta * 2.2);
    const elapsed = clock.getElapsedTime();
    const storeState = useGameStore.getState();
    const atmosphereElapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay, rawWeatherMode } = getEffectiveAtmosphereModes(
      storeState,
      atmosphereElapsed,
    );

    targetRef.lightningFlash = weatherRuntimeState.lightningFlash;
    resolveAtmosphereFrame(
      rawTimeOfDay,
      rawWeatherMode,
      atmosphereElapsed,
      targetRef,
      storeState.currentArea,
    );

    const celestial = getCelestialSkySnapshot(
      atmosphereElapsed,
      storeState.currentArea,
      targetRef.starIntensity,
    );

    skyMaterial.uniforms.uZenithColor.value.lerp(targetRef.zenithColor, blend);
    skyMaterial.uniforms.uMidSkyColor.value.lerp(targetRef.midSkyColor, blend);
    skyMaterial.uniforms.uHorizonColor.value.lerp(targetRef.horizonColor, blend);
    skyMaterial.uniforms.uGroundHazeColor.value.lerp(targetRef.groundHazeColor, blend);
    skyMaterial.uniforms.uSunDirection.value
      .lerp(targetRef.sunDirection, blend)
      .normalize();
    skyMaterial.uniforms.uSunGlowColor.value.lerp(targetRef.sunGlowColor, blend);
    skyMaterial.uniforms.uStarIntensity.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uStarIntensity.value,
      targetRef.starIntensity,
      blend,
    );
    skyMaterial.uniforms.uMoonPhase.value = celestial.moonPhase;
    skyMaterial.uniforms.uAuroraStrength.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uAuroraStrength.value,
      celestial.auroraStrength,
      blend,
    );
    const desiredCloudCover = THREE.MathUtils.clamp(
      Math.max(0.16, targetRef.cloudFactor, targetRef.rainFactor * 0.72)
        + targetRef.cloudCoverBias,
      0.05,
      0.98,
    );
    const desiredStorm = THREE.MathUtils.clamp(
      (targetRef.rainFactor - 0.35) * 1.15,
      0,
      1,
    );
    skyMaterial.uniforms.uCloudCover.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uCloudCover.value,
      desiredCloudCover,
      blend,
    );
    skyMaterial.uniforms.uStormFactor.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uStormFactor.value,
      desiredStorm,
      blend,
    );
    skyMaterial.uniforms.uCloudScale.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uCloudScale.value,
      targetRef.cloudScale,
      blend,
    );
    skyMaterial.uniforms.uStarDensity.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uStarDensity.value,
      targetRef.starDensityScale,
      blend,
    );
    skyMaterial.uniforms.uAuroraHue.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uAuroraHue.value,
      targetRef.auroraHueShift,
      blend,
    );
    skyMaterial.uniforms.uHorizonGlow.value = THREE.MathUtils.lerp(
      skyMaterial.uniforms.uHorizonGlow.value,
      targetRef.horizonGlowScale,
      blend,
    );
    skyMaterial.uniforms.uSiderealAngle.value = elapsed * 0.0048;
    skyMaterial.uniforms.uTime.value = elapsed;
  });

  useEffect(() => {
    skyMaterial.uniforms.uDetail.value = detail;
  }, [detail, skyMaterial]);

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
    };
  }, [skyMaterial]);

  // renderOrder hoch in der opaken Liste statt -10: Vorher wurde
  // der Himmel als Erstes fullscreen geschadet und danach fast
  // komplett von der Szene überzeichnet (Overdraw des teuersten
  // Fragment-Shaders der Szene). Jetzt rendern erst alle opaken
  // Objekte (renderOrder < 10) und schreiben Tiefe; der Himmel
  // (depthWrite=false, Tiefe wird getestet) schadet nur noch die
  // tatsächlich sichtbaren Himmelpixel. Transparente Objekte
  // rendert Three immer nach der opaken Liste, also auch nach
  // dem Himmel — Bild identisch. Low-Detail (detail=0) bekommt
  // zusätzlich eine gröbere Kugel: Die Richtung wird im
  // Fragment-Shader normalisiert, der Farbverlauf bleibt gleich.
  return (
    <mesh material={skyMaterial} renderOrder={10}>
      <sphereGeometry args={detail > 0 ? [120, 48, 32] : [120, 24, 16]} />
    </mesh>
  );
}
