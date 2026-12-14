import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { PropMaterial } from './PropMaterials';
import {
  createRowboatHullGeometry,
  createRowboatStrakeGeometry,
  createRowboatTransomGeometry,
  getRowboatMooringRopePoints,
  ROWBOAT_OAR_LENGTH,
  ROWBOAT_RIB_Z,
  ROWBOAT_THWARTS,
  rowboatGunwalePoints,
  rowboatHalfBeamAt,
  rowboatStationAtZ,
} from './rowboatGeometry';

/**
 * Ruderboot des Flüsterbachs (Punkt 10): gelofteter Holzrumpf mit
 * Plankenbändern, Heckspiegel, Spanten, Bodenbrettern, drei
 * Duchten, Dollbord-Leisten, Steven, Kiel, Dollen und zwei Rudern
 * mit Blättern — ersetzt den alten Box-Rumpf mit einem Stock als
 * Ruder. Sitzfunktion/Bobbing bleiben in InteractiveSeatProp.
 */
export function RowboatProp() {
  const geometries = useMemo(() => {
    const hull = createRowboatHullGeometry();
    const transom = createRowboatTransomGeometry();
    const strakes: THREE.BufferGeometry[] = [];
    // Drei Plankenbänder je Bordwand (Wasserpass bis Dollbord).
    const bands: Array<[number, number]> = [
      [0.42, 0.62],
      [0.64, 0.82],
      [0.84, 0.99],
    ];
    for (const side of [-1, 1] as const) {
      for (const [sInner, sOuter] of bands) {
        strakes.push(createRowboatStrakeGeometry(side, sInner, sOuter));
      }
    }
    const gunwales = ([-1, 1] as const).map((side) => {
      const curve = new THREE.CatmullRomCurve3(rowboatGunwalePoints(side));
      return new THREE.TubeGeometry(curve, 32, 0.028, 7, false);
    });
    // Vertäuung: Seil vom Bugbeschlag exakt zum Stegpfosten. Die
    // Punkte sind aus der gemeinsamen Spezifikation abgeleitet, weil
    // Boot und Steg unterschiedlich gedreht sind.
    const ropeCurve = new THREE.CatmullRomCurve3(
      getRowboatMooringRopePoints().map(
        (point) => new THREE.Vector3(point.x, point.y, point.z),
      ),
    );
    const rope = new THREE.TubeGeometry(ropeCurve, 16, 0.014, 6, false);
    return { hull, transom, strakes, gunwales, rope };
  }, []);

  useEffect(
    () => () => {
      geometries.hull.dispose();
      geometries.transom.dispose();
      geometries.rope.dispose();
      geometries.strakes.forEach((g) => g.dispose());
      geometries.gunwales.forEach((g) => g.dispose());
    },
    [geometries],
  );

  // Paket D (Texturen): verwittertes Boots-Holz mit vollem PBR-Set;
  // die Rumpf-UVs sind weltmaßstäblich (rowboatGeometry), daher
  // Repeat 1×1. Kleine Bauteile bekommen ihre echte Größe als sizeM.
  const woodMat = (color: string, roughness = 0.8) => (
    <PropMaterial
      surface="wood-weathered"
      color={color}
      roughness={roughness}
      weathering={0.65}
      side={THREE.DoubleSide}
      sizeM={[1.1, 1.1]}
    />
  );

  return (
    <group>
      {/* Rumpfschale + Heckspiegel */}
      <mesh geometry={geometries.hull} castShadow receiveShadow>
        {woodMat('#7d5638', 0.82)}
      </mesh>
      <mesh geometry={geometries.transom} castShadow receiveShadow>
        {woodMat('#6e4d33', 0.84)}
      </mesh>
      {/* Plankenbänder in wechselnden Holztönen */}
      {geometries.strakes.map((geo, i) => (
        <mesh key={`strake-${i}`} geometry={geo} castShadow>
          {woodMat(['#8a6544', '#7d5a3c', '#93704c'][i % 3], 0.8)}
        </mesh>
      ))}
      {/* Dollbord-Leisten entlang der Sheer-Linie */}
      {geometries.gunwales.map((geo, i) => (
        <mesh key={`gunwale-${i}`} geometry={geo} castShadow>
          {woodMat('#5f4230', 0.78)}
        </mesh>
      ))}
      {/* Steven (Bugpfosten) + Kielstreifen */}
      <mesh position={[0, 0.22, 0.99]} rotation={[0.5, 0, 0]} castShadow>
        <boxGeometry args={[0.055, 0.34, 0.07]} />
        {woodMat('#5f4230', 0.8)}
      </mesh>
      <mesh position={[0, -0.155, -0.1]} rotation={[0.02, 0, 0]} castShadow>
        <boxGeometry args={[0.05, 0.035, 1.35]} />
        {woodMat('#543a28', 0.86)}
      </mesh>

      {/* Bodenbretter (Gräting) über dem Kiel */}
      {[-0.24, -0.12, 0, 0.12, 0.24].map((px, i) => (
        <mesh key={`floor-${i}`} position={[px, -0.055 + Math.abs(px) * 0.12, -0.05]} receiveShadow>
          <boxGeometry args={[0.1, 0.02, 1.45 - Math.abs(px) * 1.1]} />
          {woodMat(i % 2 === 0 ? '#8a6544' : '#7d5a3c', 0.86)}
        </mesh>
      ))}
      {/* Spanten: gebogene Rippen innen (3 Segmente je Spant) */}
      {ROWBOAT_RIB_Z.map((rz, i) => {
        const halfBeam = rowboatHalfBeamAt(rowboatStationAtZ(rz));
        return (
          <group key={`rib-${i}`} position={[0, 0, rz]}>
            <mesh position={[0, -0.045, 0]} castShadow>
              <boxGeometry args={[halfBeam * 1.15, 0.035, 0.045]} />
              {woodMat('#6e4d33', 0.84)}
            </mesh>
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * halfBeam * 0.78, 0.05, 0]}
                rotation={[0, 0, side * 0.62]}
                castShadow
              >
                <boxGeometry args={[0.04, 0.3, 0.045]} />
                {woodMat('#6e4d33', 0.84)}
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Duchten (Sitzbänke) mit Stützen und Knieen */}
      {ROWBOAT_THWARTS.map((thwart, i) => (
        <group key={`thwart-${i}`} position={[0, 0, thwart.z]}>
          <mesh position={[0, thwart.topY - 0.022, 0]} castShadow receiveShadow>
            <boxGeometry args={[thwart.width, 0.045, 0.3]} />
            {woodMat('#9b6e49', 0.76)}
          </mesh>
          {/* Plankenfuge der Ducht */}
          <mesh position={[0, thwart.topY + 0.001, 0]}>
            <boxGeometry args={[thwart.width * 0.96, 0.004, 0.014]} />
            <PropMaterial surface="wood-dark" color="#4c3524" roughness={0.9} sizeM={[0.7, 0.1]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * (thwart.width / 2 - 0.07), thwart.topY - 0.11, 0]}
              castShadow
            >
              <boxGeometry args={[0.045, 0.16, 0.24]} />
              {woodMat('#745339', 0.84)}
            </mesh>
          ))}
        </group>
      ))}
      {/* Bugdeck (kleines Vordeck) */}
      <mesh position={[0, 0.235, 0.82]} rotation={[-0.16, 0, 0]} castShadow>
        <boxGeometry args={[0.42, 0.03, 0.42]} />
        {woodMat('#855a3b', 0.8)}
      </mesh>

      {/* Dollen (Ruderlager) aus Metall an der Hauptducht */}
      {[-1, 1].map((side) => (
        <group key={`oarlock-${side}`} position={[side * 0.45, 0.22, 0.02]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.016, 0.02, 0.07, 8]} />
            <PropMaterial surface="iron" color="#4c5054" roughness={0.4} sizeM={[0.15, 0.15]} />
          </mesh>
          <mesh position={[0, 0.045, 0]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.032, 0.009, 6, 14, Math.PI]} />
            <PropMaterial surface="steel" color="#5d6165" roughness={0.35} sizeM={[0.15, 0.15]} />
          </mesh>
        </group>
      ))}

      {/* Zwei Ruder mit Griff, Schaft und Blatt, längs im Boot abgelegt */}
      {[-1, 1].map((side) => (
        <group
          key={`oar-${side}`}
          position={[side * 0.27, 0.1, -0.08]}
          rotation={[0, side * 0.045, 0]}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.016, 0.02, ROWBOAT_OAR_LENGTH - 0.42, 8]} />
            {woodMat('#a67c52', 0.74)}
          </mesh>
          {/* Griffknauf */}
          <mesh position={[0, 0.005, -(ROWBOAT_OAR_LENGTH / 2 - 0.18)]} castShadow>
            <sphereGeometry args={[0.028, 9, 7]} />
            {woodMat('#8a6544', 0.76)}
          </mesh>
          {/* Ruderblatt: flach auslaufend zum Bug */}
          <mesh
            position={[0, -0.01, ROWBOAT_OAR_LENGTH / 2 - 0.32]}
            rotation={[0.06, 0, 0]}
            castShadow
          >
            <boxGeometry args={[0.11, 0.018, 0.46]} />
            {woodMat('#93704c', 0.78)}
          </mesh>
          {/* Leder-Manschette am Dollenpunkt */}
          <mesh position={[0, 0.002, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.024, 0.024, 0.09, 8]} />
            <PropMaterial surface="leather" color="#5d4232" roughness={0.9} sizeM={[0.2, 0.2]} />
          </mesh>
        </group>
      ))}

      {/* Seilrolle + Vertäuung zum Steg */}
      <mesh position={[-0.18, 0.02, -0.78]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.09, 0.028, 7, 18]} />
        <PropMaterial surface="rope" color="#b39a72" roughness={0.95} sizeM={[0.3, 0.3]} />
      </mesh>
      <mesh geometry={geometries.rope} castShadow>
        <PropMaterial surface="rope" color="#b39a72" roughness={0.95} sizeM={[0.3, 0.3]} />
      </mesh>
      {/* Messing-Nieten an Dollbord und Spiegel */}
      {[-0.7, -0.35, 0, 0.35, 0.7].map((rz, i) => {
        const halfBeam = rowboatHalfBeamAt(rowboatStationAtZ(rz));
        return [-1, 1].map((side) => (
          <mesh key={`rivet-${i}-${side}`} position={[side * (halfBeam + 0.01), 0.14, rz]}>
            <sphereGeometry args={[0.013, 7, 6]} />
            <PropMaterial surface="brass" color="#caa257" roughness={0.3} sizeM={[0.1, 0.1]} />
          </mesh>
        ));
      })}
    </group>
  );
}
