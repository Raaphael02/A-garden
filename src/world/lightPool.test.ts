import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  LightPoolSyncer,
  TARGET_POINT_LIGHTS,
  TARGET_SPOT_LIGHTS,
  countVisibleLights,
  fillerCountFor,
  markAsLightPoolFiller,
  syncLightPool,
} from './lightPool';

function buildScene(realPoint: number, realSpot: number) {
  const scene = new THREE.Scene();
  const areaGroup = new THREE.Group();
  scene.add(areaGroup);
  const realLights: THREE.Light[] = [];
  for (let i = 0; i < realPoint; i += 1) {
    const light = new THREE.PointLight(0xffd28a, 1);
    areaGroup.add(light);
    realLights.push(light);
  }
  for (let i = 0; i < realSpot; i += 1) {
    const light = new THREE.SpotLight(0xffe0ae, 1);
    areaGroup.add(light);
    realLights.push(light);
  }
  const fillerGroup = new THREE.Group();
  scene.add(fillerGroup);
  for (let i = 0; i < TARGET_POINT_LIGHTS; i += 1) {
    fillerGroup.add(markAsLightPoolFiller(new THREE.PointLight(0xffffff, 0)));
  }
  for (let i = 0; i < TARGET_SPOT_LIGHTS; i += 1) {
    const spot = markAsLightPoolFiller(new THREE.SpotLight(0xffffff, 0));
    fillerGroup.add(spot);
    fillerGroup.add(spot.target);
  }
  return { scene, areaGroup, realLights };
}

describe('fillerCountFor', () => {
  it('ergänzt auf das Ziel und klemmt an beiden Enden', () => {
    expect(fillerCountFor(0, 13)).toBe(13);
    expect(fillerCountFor(9, 13)).toBe(4);
    expect(fillerCountFor(13, 13)).toBe(0);
    expect(fillerCountFor(20, 13)).toBe(0);
    expect(fillerCountFor(-3, 13)).toBe(13);
    expect(fillerCountFor(2, 0)).toBe(0);
  });
});

describe('syncLightPool', () => {
  it('hält die Gesamtzahl in jedem Gebiet konstant (Inventur lightPool.ts)', () => {
    // Statische PointLights je Gebiet + 0..4 Deko-Lichter.
    const areas: Array<[string, number, number]> = [
      ['first-meadow', 9, 1],
      ['memory-forest', 0, 0],
      ['evening-field', 3, 0],
      ['treehouse', 1, 0],
      ['star-garden', 2, 0],
      ['greenhouse', 1, 0],
      ['secret-grove', 3, 0],
      ['sunlit-glade', 1, 0],
      ['whispering-brook', 0, 0],
    ];
    for (const [, staticPoint, spot] of areas) {
      for (const decoLights of [0, 1, 4]) {
        const { scene } = buildScene(staticPoint + decoLights, spot);
        const result = syncLightPool(scene);
        expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);
        expect(result.totalSpot).toBe(TARGET_SPOT_LIGHTS);
        expect(result.overflowPoint).toBe(0);
        expect(result.overflowSpot).toBe(0);
      }
    }
  });

  it('kompensiert Laufzeit-Toggles (visible, Mount/Unmount) ohne Summenänderung', () => {
    const { scene, areaGroup, realLights } = buildScene(3, 0);
    expect(syncLightPool(scene).totalPoint).toBe(TARGET_POINT_LIGHTS);

    // Lampe ausblenden (Dachboden-Cutaway / Traumzustand / ZoneStreaming).
    realLights[0].visible = false;
    let result = syncLightPool(scene);
    expect(result.real.point).toBe(2);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);

    // Ganzen Teilbaum ausblenden.
    areaGroup.visible = false;
    result = syncLightPool(scene);
    expect(result.real.point).toBe(0);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);
    areaGroup.visible = true;
    realLights[0].visible = true;

    // Deko-Laterne platzieren (Mount) und wieder entfernen.
    const deco = new THREE.PointLight(0xffd28a, 1);
    areaGroup.add(deco);
    result = syncLightPool(scene);
    expect(result.real.point).toBe(4);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);
    areaGroup.remove(deco);
    result = syncLightPool(scene);
    expect(result.real.point).toBe(3);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);
    expect(result.totalSpot).toBe(TARGET_SPOT_LIGHTS);
  });

  it('meldet Overflow, statt echte Lichter abzuschalten', () => {
    const { scene, realLights } = buildScene(TARGET_POINT_LIGHTS + 2, 0);
    const result = syncLightPool(scene);
    expect(result.overflowPoint).toBe(2);
    expect(result.fillerPoint).toBe(0);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS + 2);
    // Alle echten Lichter bleiben sichtbar.
    expect(realLights.every((light) => light.visible)).toBe(true);
  });

  it('Füller sind wirkungslos: Intensität 0, kein Schatten, weit weg', () => {
    const { scene } = buildScene(0, 0);
    syncLightPool(scene);
    let fillerCount = 0;
    scene.traverse((object) => {
      if (object.userData.lightPoolFiller === true) {
        fillerCount += 1;
        const light = object as THREE.PointLight;
        expect(light.intensity).toBe(0);
        expect(light.castShadow).toBe(false);
        expect(light.position.y).toBeLessThan(-100);
      }
    });
    expect(fillerCount).toBe(TARGET_POINT_LIGHTS + TARGET_SPOT_LIGHTS);
  });
});

describe('countVisibleLights', () => {
  it('zählt nur sichtbare echte Lichter, keine Füller', () => {
    const { scene, realLights } = buildScene(2, 1);
    scene.add(new THREE.DirectionalLight());
    scene.add(new THREE.HemisphereLight());
    syncLightPool(scene);
    expect(countVisibleLights(scene)).toEqual({
      point: 2,
      spot: 1,
      directional: 1,
      hemisphere: 1,
    });
    realLights[0].visible = false;
    expect(countVisibleLights(scene).point).toBe(1);
  });
});

describe('LightPoolSyncer (Cache-Pfad pro Frame)', () => {
  it('findet anfangs unsichtbare Lichter wieder, wenn sie sichtbar werden', () => {
    const { scene, areaGroup, realLights } = buildScene(2, 0);
    // Wie Dachboden/Traumzustand: Licht existiert, ist aber versteckt.
    const hiddenGroup = new THREE.Group();
    hiddenGroup.visible = false;
    const hiddenLight = new THREE.PointLight(0xb9f5e6, 1);
    hiddenGroup.add(hiddenLight);
    areaGroup.add(hiddenGroup);

    const syncer = new LightPoolSyncer();
    let result = syncer.sync(scene);
    expect(result.real.point).toBe(2);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);

    hiddenGroup.visible = true;
    result = syncer.sync(scene);
    expect(result.real.point).toBe(3);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);

    realLights[0].visible = false;
    result = syncer.sync(scene);
    expect(result.real.point).toBe(2);
    expect(result.totalPoint).toBe(TARGET_POINT_LIGHTS);
  });

  it('zählt entfernte Lichter nicht mehr und neue erst nach invalidate', () => {
    const { scene, areaGroup, realLights } = buildScene(2, 0);
    const syncer = new LightPoolSyncer();
    expect(syncer.sync(scene).real.point).toBe(2);

    areaGroup.remove(realLights[0]);
    expect(syncer.sync(scene).real.point).toBe(1);
    expect(syncer.sync(scene).totalPoint).toBe(TARGET_POINT_LIGHTS);

    areaGroup.add(new THREE.PointLight(0xffd28a, 1));
    // Ohne invalidate kennt der Cache das neue Licht noch nicht –
    // die Komponente invalidiert bei Store-Änderungen, das
    // Sicherheits-Intervall fängt den Rest.
    expect(syncer.sync(scene).real.point).toBe(1);
    syncer.invalidate();
    expect(syncer.sync(scene).real.point).toBe(2);
    expect(syncer.sync(scene).totalPoint).toBe(TARGET_POINT_LIGHTS);
  });
});
