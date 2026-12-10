"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Nameplate, type NameplateRow } from "@/components/nameplate";
import * as THREE from "three";
import {
  useGameStore,
  type CharClass,
  type NetworkPlayer,
} from "@/lib/game-store";

const CLASS_COLORS: Record<CharClass, string> = {
  Warrior: "#c0392b",
  Rogue: "#27ae60",
  Wizard: "#2980b9",
  Cleric: "#f1c40f",
  Bard: "#8e44ad",
};

const CLASS_DARK: Record<CharClass, string> = {
  Warrior: "#572b27",
  Rogue: "#174a36",
  Wizard: "#172d60",
  Cleric: "#79602a",
  Bard: "#45245e",
};

const CLASS_METAL: Record<CharClass, string> = {
  Warrior: "#d0a15e",
  Rogue: "#91b69a",
  Wizard: "#b4c9f5",
  Cleric: "#f5d477",
  Bard: "#d9a8ed",
};

const PLAYER_PLATE_STYLE = {
  bg: "rgba(2,6,23,0.8)",
  border: "rgba(255,255,255,0.15)",
  radius: 6,
  padX: 10,
  padY: 4,
  gap: 1,
};

// Pagalbinė funkcija: sukuria anatomišką profilį per LatheGeometry
function createLatheProfile(points: [number, number][], segments = 24) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Žaidėjas atvaizduojamas pagal ID. Vardas ir klasė nekinta, todėl skaitomi
 * vieną kartą; padėtis, sukimasis ir atakos skaitiklis – kiekviename kadre.
 */
export function PlayerMesh({
  playerId,
  isSelf,
}: {
  playerId: string;
  isSelf: boolean;
}) {
  const [player] = useState<NetworkPlayer>(
    () => useGameStore.getState().players[playerId],
  );
  const [initialPosition] = useState<[number, number, number]>(() => [
    player.x,
    0,
    player.z,
  ]);
  const groupRef = useRef<THREE.Group>(null);
  const pelvisRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  const leftHipRef = useRef<THREE.Group>(null);
  const rightHipRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  const leftShoulderRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);

  const capeRef = useRef<THREE.Mesh>(null);
  const orbRef = useRef<THREE.Mesh>(null);

  const prevPosRef = useRef(new THREE.Vector3(player.x, 0, player.z));
  const walkPhaseRef = useRef(0);
  const smoothSpeedRef = useRef(0);
  const attackTimerRef = useRef(0);
  const prevAttackTriggerRef = useRef(player.attackTrigger ?? 0);

  const color = CLASS_COLORS[player.charClass] || "#7f8c8d";
  const dark = CLASS_DARK[player.charClass] || "#1e272e";
  const metal = CLASS_METAL[player.charClass] || "#d4af37";

  const isWizard = player.charClass === "Wizard";
  const isCleric = player.charClass === "Cleric";
  const isRogue = player.charClass === "Rogue";
  const isBard = player.charClass === "Bard";
  const isWarrior = player.charClass === "Warrior";

  // =========================
  // PROCEDŪRINĖS ANATOMINĖS GEOMETRIJOS
  // =========================
  const geometries = useMemo(() => {
    // Anatomiškas liemuo (siauresnis juosmuo, platėjanti krūtinė ir pečiai)
    const torso = createLatheProfile(
      [
        [0.0, 0.0],
        [0.145, 0.02], // klubai
        [0.132, 0.14], // juosmuo
        [0.165, 0.3], // šonkauliai
        [0.195, 0.44], // krūtinė
        [0.175, 0.52], // pečiai
        [0.075, 0.56], // kaklo pagrindas
        [0.0, 0.56],
      ],
      28,
    );
    torso.scale(1.18, 1, 0.76); // žmogaus liemuo platesnis per pečius nei gyliu

    // Šlaunis (raumenų forma)
    const thigh = createLatheProfile(
      [
        [0.0, 0.0],
        [0.088, -0.02],
        [0.095, -0.12],
        [0.082, -0.26],
        [0.066, -0.37],
        [0.0, -0.39],
      ],
      20,
    );
    thigh.scale(0.95, 1, 1.05);

    // Blauzda (su blauzdos raumeniu)
    const calf = createLatheProfile(
      [
        [0.0, 0.0],
        [0.064, -0.02],
        [0.074, -0.11], // blauzdos raumuo
        [0.056, -0.25],
        [0.044, -0.36], // kulkšnis
        [0.0, -0.38],
      ],
      20,
    );

    // Žastas
    const upperArm = createLatheProfile(
      [
        [0.0, 0.0],
        [0.062, -0.02],
        [0.066, -0.11], // bicepsas / tricepsas
        [0.052, -0.24],
        [0.0, -0.26],
      ],
      18,
    );

    // Dilbis
    const forearm = createLatheProfile(
      [
        [0.0, 0.0],
        [0.054, -0.02],
        [0.058, -0.08],
        [0.042, -0.22],
        [0.036, -0.25], // riešas
        [0.0, -0.26],
      ],
      18,
    );

    // Realistiškesnė galva (kiaušinio / žandikaulio proporcijos)
    const head = createLatheProfile(
      [
        [0.0, -0.115], // smakras
        [0.042, -0.105],
        [0.078, -0.07], // žandikaulis
        [0.096, -0.01], // skruostai
        [0.102, 0.045], // smilkiniai
        [0.095, 0.095], // kakta
        [0.065, 0.125], // viršugalvis
        [0.0, 0.135],
      ],
      28,
    );
    head.scale(0.92, 1, 1.06);

    // Ilga mantija / sutana (Wizard / Cleric)
    const robeSkirt = createLatheProfile(
      [
        [0.29, -0.78],
        [0.24, -0.45],
        [0.18, -0.15],
        [0.15, 0.04],
      ],
      28,
    );
    robeSkirt.scale(1.15, 1, 0.88);

    // Bangos ant mantijos klostėms
    const rPos = robeSkirt.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const x = rPos.getX(i);
      const y = rPos.getY(i);
      const z = rPos.getZ(i);
      const angle = Math.atan2(z, x);
      const depthFactor = Math.min(1, Math.abs(y) / 0.78);
      const pleat = Math.sin(angle * 10) * 0.016 * depthFactor;
      rPos.setX(i, x + Math.cos(angle) * pleat);
      rPos.setZ(i, z + Math.sin(angle) * pleat);
    }
    robeSkirt.computeVertexNormals();

    // Realistiškas krentantis apsiaustas su klostėmis
    const cape = new THREE.CylinderGeometry(
      0.19,
      0.52,
      1.22,
      28,
      12,
      true,
      Math.PI * 0.64,
      Math.PI * 0.72,
    );
    const cPos = cape.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i);
      const y = cPos.getY(i);
      const z = cPos.getZ(i);
      const t = 1 - (y + 0.61) / 1.22; // 0 viršuje, 1 apačioje
      const wave = Math.sin(x * 16) * 0.022 * t;
      cPos.setZ(i, z - t * 0.16 + wave);
    }
    cape.computeVertexNormals();

    // Plieninio kardo ašmenys su grioveliu (fuller)
    const swordShape = new THREE.Shape();
    swordShape.moveTo(-0.036, 0);
    swordShape.lineTo(0.036, 0);
    swordShape.lineTo(0.024, 0.64);
    swordShape.lineTo(0, 0.78);
    swordShape.lineTo(-0.024, 0.64);
    swordShape.closePath();

    const swordBlade = new THREE.ExtrudeGeometry(swordShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    swordBlade.center();

    // Skydas (Warrior)
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, 0.34);
    shieldShape.quadraticCurveTo(0.26, 0.32, 0.25, 0.05);
    shieldShape.quadraticCurveTo(0.22, -0.22, 0, -0.36);
    shieldShape.quadraticCurveTo(-0.22, -0.22, -0.25, 0.05);
    shieldShape.quadraticCurveTo(-0.26, 0.32, 0, 0.34);

    const shield = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 3,
    });
    shield.center();

    return {
      torso,
      thigh,
      calf,
      upperArm,
      forearm,
      head,
      robeSkirt,
      cape,
      swordBlade,
      shield,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  // =========================
  // REALISTINĖ JUDĖJIMO IR KVĖPAVIMO ANIMACIJA
  // =========================
  useFrame((state, delta) => {
    const group = groupRef.current;
    const pelvis = pelvisRef.current;
    const torso = torsoRef.current;
    const head = headRef.current;

    if (!group || !pelvis || !torso || !head) return;

    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const lerp = Math.min(1, dt * 12);

    const livePlayer = useGameStore.getState().players[playerId] ?? player;

    group.position.x = THREE.MathUtils.lerp(
      group.position.x,
      livePlayer.x,
      lerp,
    );
    group.position.z = THREE.MathUtils.lerp(
      group.position.z,
      livePlayer.z,
      lerp,
    );

    const rotDiff = Math.atan2(
      Math.sin(livePlayer.rotationY - group.rotation.y),
      Math.cos(livePlayer.rotationY - group.rotation.y),
    );
    group.rotation.y += rotDiff * lerp;

    // Faktinis greitis
    const dx = group.position.x - prevPosRef.current.x;
    const dz = group.position.z - prevPosRef.current.z;
    prevPosRef.current.set(group.position.x, 0, group.position.z);

    const instantSpeed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
    smoothSpeedRef.current = THREE.MathUtils.lerp(
      smoothSpeedRef.current,
      instantSpeed,
      dt * 10,
    );

    const move = THREE.MathUtils.clamp(smoothSpeedRef.current / 3.6, 0, 1);
    walkPhaseRef.current += dt * (1.5 + move * 8.5);
    const phase = walkPhaseRef.current;

    // Dubens judėjimas (vertikalus žingsnio kritimas + klubų siūbavimas)
    const stepBounce = -Math.abs(Math.cos(phase)) * 0.032 * move;
    const breathY = Math.sin(time * 2.0) * 0.008;
    pelvis.position.y = 0.86 + stepBounce + breathY;
    pelvis.rotation.z = Math.sin(phase) * 0.035 * move;
    pelvis.rotation.y = Math.sin(phase) * 0.06 * move;

    // Liemens kompensacija ir kvėpavimas
    torso.rotation.x = 0.03 + move * 0.08 + Math.sin(time * 2.0) * 0.015;
    torso.rotation.y =
      -Math.sin(phase) * 0.09 * move + Math.sin(time * 0.9) * 0.02;
    torso.rotation.z = -Math.sin(phase) * 0.025 * move;

    // Galvos stabilizacija (žmogaus galva išlieka lygi einant)
    head.rotation.x = -torso.rotation.x * 0.65 + Math.sin(time * 1.4) * 0.02;
    head.rotation.y =
      -torso.rotation.y * 0.5 +
      THREE.MathUtils.clamp(rotDiff * 1.4, -0.35, 0.35) +
      Math.sin(time * 0.7) * 0.03;

    // Kojų ir kelių kinematika
    if (
      leftHipRef.current &&
      rightHipRef.current &&
      leftKneeRef.current &&
      rightKneeRef.current
    ) {
      const leftSwing = Math.sin(phase) * 0.58 * move;
      const rightSwing = Math.sin(phase + Math.PI) * 0.58 * move;

      leftHipRef.current.rotation.x = leftSwing;
      rightHipRef.current.rotation.x = rightSwing;

      // Kelis lenkiasi tik atgal (niekada į priekį!)
      leftKneeRef.current.rotation.x =
        Math.max(0, -Math.sin(phase - 0.5)) * 0.85 * move + 0.04;
      rightKneeRef.current.rotation.x =
        Math.max(0, -Math.sin(phase + Math.PI - 0.5)) * 0.85 * move + 0.04;
    }

    // Rankų ir alkūnių kinematika
    if (
      leftShoulderRef.current &&
      rightShoulderRef.current &&
      leftElbowRef.current &&
      rightElbowRef.current
    ) {
      const leftArmSwing = -Math.sin(phase) * 0.42 * move;
      const rightArmSwing = -Math.sin(phase + Math.PI) * 0.32 * move;

      leftShoulderRef.current.rotation.x =
        leftArmSwing + (isWarrior ? -0.18 : 0.04);
      leftShoulderRef.current.rotation.z = 0.08 + Math.sin(time * 1.8) * 0.015;
      leftElbowRef.current.rotation.x =
        (isWarrior ? -0.55 : -0.22) - Math.max(0, -leftArmSwing) * 0.35;

      // Dešinė ranka laiko ginklą natūralia poza
      rightShoulderRef.current.rotation.x =
        rightArmSwing - 0.22 + Math.sin(time * 1.6) * 0.02;
      rightShoulderRef.current.rotation.z = -0.08;
      rightElbowRef.current.rotation.x =
        -0.48 - Math.max(0, -rightArmSwing) * 0.3;

      // Atakos animacija (smūgis / burtai)
      const livePlayerForAttack = useGameStore.getState().players[playerId];
      const currentTrigger = livePlayerForAttack?.attackTrigger ?? 0;
      if (currentTrigger !== prevAttackTriggerRef.current) {
        prevAttackTriggerRef.current = currentTrigger;
        attackTimerRef.current = 0.4;
      }
      if (attackTimerRef.current > 0) {
        attackTimerRef.current = Math.max(0, attackTimerRef.current - delta);
        const atkT = 1 - attackTimerRef.current / 0.4;
        const swing = Math.sin(atkT * Math.PI);
        rightShoulderRef.current.rotation.x -= swing * 1.35;
        rightShoulderRef.current.rotation.z += swing * 0.35;
        rightElbowRef.current.rotation.x -= swing * 0.45;
      }
    }

    // Apsiausto fizika
    if (capeRef.current) {
      capeRef.current.rotation.x =
        0.06 +
        move * 0.34 +
        Math.sin(time * 2.8 + phase) * (0.025 + move * 0.06);
      capeRef.current.rotation.z = Math.sin(time * 1.9) * 0.02;
    }

    // Mago / kliriko kristalo pulsacija
    if (orbRef.current) {
      orbRef.current.rotation.y = time * 1.6;
      orbRef.current.rotation.z = Math.sin(time * 2.1) * 0.15;
    }
  });

  const skinColor = "#d9a482";
  const skinShadow = "#b98160";

  const nameplateRows = useMemo<NameplateRow[]>(() => {
    const rows: NameplateRow[] = [
      {
        kind: "text",
        text: player.charClass.toUpperCase(),
        color: metal,
        size: 9,
        weight: 700,
        tracking: 1.8,
      },
      { kind: "text", text: player.name, color: "#ffffff", size: 12, weight: 600 },
    ];
    if (isSelf) {
      rows.push({
        kind: "text",
        text: "YOU",
        color: "#6ee7b7",
        size: 8,
        weight: 600,
        tracking: 1.2,
      });
    }
    return rows;
  }, [player.charClass, player.name, metal, isSelf]);

  return (
    <group ref={groupRef} position={initialPosition}>
      {/* =========================
          ŽAIDĖJO PASIRINKIMO ŽIEDAS
      ========================= */}
      {isSelf && (
        <group position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.56, 64]} />
          <meshBasicMaterial
            color="#e6c27a"
            transparent
            opacity={0.85}
            side={THREE.DoubleSide}
          />
          <mesh position={[0, 0, -0.002]}>
            <ringGeometry args={[0.62, 0.635, 64]} />
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={0.3}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      )}

      {/* =========================
          DUBUO IR APATINĖ KŪNO DALIS (y = 0.86)
      ========================= */}
      <group ref={pelvisRef} position={[0, 0.86, 0]}>
        {/* Klubai / kelnės */}
        <mesh scale={[1.15, 0.72, 0.85]} castShadow receiveShadow>
          <sphereGeometry args={[0.165, 24, 20]} />
          <meshStandardMaterial
            color={dark}
            roughness={0.85}
            metalness={0.05}
          />
        </mesh>

        {/* Mantija / sutana (Wizard ir Cleric) */}
        {(isWizard || isCleric) && (
          <mesh
            geometry={geometries.robeSkirt}
            position={[0, 0.02, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={isCleric ? "#e8e3d9" : color}
              roughness={0.88}
              metalness={0.04}
              side={THREE.DoubleSide}
            />
          </mesh>
        )}

        {/* Šarvo sijonėlis / tassets (Warrior) */}
        {isWarrior &&
          [-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * 0.135, -0.08, 0.09]}
              rotation={[-0.18, side * 0.25, side * -0.12]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.13, 0.2, 0.022]} />
              <meshPhysicalMaterial
                color="#7c8791"
                metalness={0.88}
                roughness={0.26}
                clearcoat={0.25}
              />
            </mesh>
          ))}

        {/* =========================
            KOJOS (KLUBAS -> KELIS -> AULINIS BATAS)
        ========================= */}
        {[-1, 1].map((side) => (
          <group
            key={side}
            ref={side === -1 ? leftHipRef : rightHipRef}
            position={[side * 0.115, -0.03, 0]}
          >
            {/* Šlaunis */}
            <mesh geometry={geometries.thigh} castShadow receiveShadow>
              <meshStandardMaterial
                color={dark}
                roughness={0.84}
                metalness={0.06}
              />
            </mesh>

            {/* Kelio sąnarys */}
            <group
              ref={side === -1 ? leftKneeRef : rightKneeRef}
              position={[0, -0.38, 0]}
            >
              {/* Kelio girnelė / šarvinis antkelis */}
              <mesh
                position={[0, 0, 0.052]}
                scale={[0.072, 0.075, 0.045]}
                castShadow
              >
                <sphereGeometry args={[1, 18, 14]} />
                <meshStandardMaterial
                  color={isWarrior || isCleric ? metal : "#3b2c23"}
                  metalness={isWarrior || isCleric ? 0.85 : 0.15}
                  roughness={0.32}
                />
              </mesh>

              {/* Blauzda */}
              <mesh geometry={geometries.calf} castShadow receiveShadow>
                <meshStandardMaterial color={dark} roughness={0.84} />
              </mesh>

              {/* Odinis / šarvuotas aulinis batas */}
              <group position={[0, -0.37, 0.015]}>
                {/* Bato aulas */}
                <mesh position={[0, 0.07, -0.015]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.066, 0.06, 0.22, 18]} />
                  <meshStandardMaterial
                    color="#2b1f1a"
                    roughness={0.62}
                    metalness={0.1}
                  />
                </mesh>

                {/* Bato atvartas */}
                <mesh position={[0, 0.17, -0.015]} castShadow>
                  <cylinderGeometry args={[0.073, 0.068, 0.045, 18]} />
                  <meshStandardMaterial color="#3c2b23" roughness={0.68} />
                </mesh>

                {/* Pėda */}
                <mesh
                  position={[0, -0.035, 0.045]}
                  scale={[0.065, 0.048, 0.135]}
                  castShadow
                  receiveShadow
                >
                  <sphereGeometry args={[1, 20, 14]} />
                  <meshStandardMaterial
                    color="#261b16"
                    roughness={0.58}
                    metalness={0.12}
                  />
                </mesh>

                {/* Padas */}
                <mesh position={[0, -0.072, 0.045]} castShadow receiveShadow>
                  <boxGeometry args={[0.115, 0.022, 0.25]} />
                  <meshStandardMaterial color="#140f0d" roughness={0.92} />
                </mesh>
              </group>
            </group>
          </group>
        ))}

        {/* =========================
            VIRŠUTINĖ KŪNO DALIS (TORSO)
        ========================= */}
        <group ref={torsoRef} position={[0, 0.02, 0]}>
          {/* Pagrindinis liemuo */}
          <mesh geometry={geometries.torso} castShadow receiveShadow>
            <meshStandardMaterial
              color={isCleric ? "#eae4d7" : color}
              roughness={0.72}
              metalness={0.12}
            />
          </mesh>

          {/* WARRIOR / CLERIC: Plieninė kirasa (krūtinės šarvas) */}
          {(isWarrior || isCleric) && (
            <group position={[0, 0.34, 0.065]}>
              <mesh
                rotation={[-0.12, 0, 0]}
                scale={[0.215, 0.21, 0.125]}
                castShadow
                receiveShadow
              >
                <sphereGeometry
                  args={[1, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.65]}
                />
                <meshPhysicalMaterial
                  color={isWarrior ? "#8a959e" : "#dcd6c8"}
                  metalness={isWarrior ? 0.9 : 0.65}
                  roughness={0.22}
                  clearcoat={0.35}
                />
              </mesh>

              {/* Centrinė šarvo briauna */}
              <mesh
                position={[0, -0.01, 0.118]}
                rotation={[-0.12, 0, 0]}
                castShadow
              >
                <boxGeometry args={[0.022, 0.28, 0.025]} />
                <meshStandardMaterial
                  color={metal}
                  metalness={0.9}
                  roughness={0.2}
                />
              </mesh>
            </group>
          )}

          {/* ROGUE / BARD: Odinis švarkas su atlapais ir diržu per krūtinę */}
          {(isRogue || isBard) && (
            <group>
              {/* Kryžminis odinis diržas */}
              <mesh
                position={[0, 0.31, 0.01]}
                rotation={[0.15, 0.2, 0.62]}
                scale={[1.15, 1, 0.85]}
                castShadow
              >
                <torusGeometry args={[0.21, 0.018, 10, 32]} />
                <meshStandardMaterial
                  color="#3b2316"
                  roughness={0.62}
                  metalness={0.15}
                />
              </mesh>

              {/* Diržo sagtis ant krūtinės */}
              <mesh
                position={[-0.06, 0.34, 0.165]}
                rotation={[0, -0.25, 0.62]}
                castShadow
              >
                <boxGeometry args={[0.045, 0.036, 0.018]} />
                <meshStandardMaterial
                  color={metal}
                  metalness={0.85}
                  roughness={0.25}
                />
              </mesh>
            </group>
          )}

          {/* Juosmens diržas */}
          <mesh
            position={[0, 0.08, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1.16, 0.84, 1]}
            castShadow
          >
            <torusGeometry args={[0.148, 0.024, 12, 32]} />
            <meshStandardMaterial
              color="#3a2214"
              roughness={0.68}
              metalness={0.12}
            />
          </mesh>

          {/* Diržo sagtis */}
          <mesh position={[0, 0.08, 0.142]} castShadow>
            <boxGeometry args={[0.065, 0.055, 0.022]} />
            <meshStandardMaterial
              color={metal}
              metalness={0.88}
              roughness={0.2}
            />
          </mesh>

          {/* Apsiaustas už nugaros (Warrior, Rogue, Bard) */}
          {(isWarrior || isRogue || isBard) && (
            <group position={[0, 0.51, -0.05]}>
              <mesh
                ref={capeRef}
                geometry={geometries.cape}
                position={[0, -0.58, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color={dark}
                  roughness={0.92}
                  metalness={0.04}
                  side={THREE.DoubleSide}
                />
              </mesh>

              {/* Pečių sąsagos */}
              {[-1, 1].map((side) => (
                <mesh
                  key={side}
                  position={[side * 0.14, -0.02, 0.13]}
                  castShadow
                >
                  <sphereGeometry args={[0.026, 16, 12]} />
                  <meshStandardMaterial
                    color={metal}
                    metalness={0.88}
                    roughness={0.22}
                  />
                </mesh>
              ))}
            </group>
          )}

          {/* =========================
              PEČIAI IR RANKOS
          ========================= */}
          {[-1, 1].map((side) => (
            <group
              key={side}
              ref={side === -1 ? leftShoulderRef : rightShoulderRef}
              position={[side * 0.245, 0.47, 0]}
            >
              {/* Antpečiai (Pauldrons) pagal klasę */}
              {isWarrior && (
                <group
                  position={[side * 0.02, 0.02, 0]}
                  rotation={[0, 0, -side * 0.25]}
                >
                  <mesh scale={[0.13, 0.095, 0.14]} castShadow receiveShadow>
                    <sphereGeometry
                      args={[1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.6]}
                    />
                    <meshPhysicalMaterial
                      color="#86929c"
                      metalness={0.9}
                      roughness={0.22}
                      clearcoat={0.35}
                    />
                  </mesh>
                  <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.115, 0.012, 8, 24]} />
                    <meshStandardMaterial
                      color={metal}
                      metalness={0.9}
                      roughness={0.2}
                    />
                  </mesh>
                </group>
              )}

              {/* Žastas */}
              <mesh
                geometry={geometries.upperArm}
                rotation={[0, 0, side * 0.08]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color={isCleric ? "#e6dfd3" : color}
                  roughness={0.74}
                  metalness={0.1}
                />
              </mesh>

              {/* Alkūnė ir dilbis */}
              <group
                ref={side === -1 ? leftElbowRef : rightElbowRef}
                position={[side * 0.02, -0.25, 0]}
              >
                <mesh geometry={geometries.forearm} castShadow receiveShadow>
                  <meshStandardMaterial
                    color={isWarrior ? "#78838c" : dark}
                    roughness={isWarrior ? 0.28 : 0.72}
                    metalness={isWarrior ? 0.85 : 0.12}
                  />
                </mesh>

                {/* Plaštaka / pirštinė */}
                <group position={[0, -0.26, 0.01]}>
                  <mesh scale={[0.044, 0.056, 0.054]} castShadow>
                    <sphereGeometry args={[1, 18, 14]} />
                    <meshStandardMaterial
                      color={isWarrior || isRogue ? "#2b1e18" : skinColor}
                      roughness={0.68}
                    />
                  </mesh>

                  {/* KAIRĖ RANKA (side === -1): Skydas kariui */}
                  {side === -1 && isWarrior && (
                    <group
                      position={[-0.055, -0.02, 0.04]}
                      rotation={[0.1, -Math.PI / 2 + 0.25, 0]}
                    >
                      <mesh
                        geometry={geometries.shield}
                        castShadow
                        receiveShadow
                      >
                        <meshPhysicalMaterial
                          color={color}
                          metalness={0.6}
                          roughness={0.32}
                          clearcoat={0.3}
                        />
                      </mesh>
                      {/* Skydo metalinis centras (umbo) */}
                      <mesh position={[0, 0.03, 0.022]} castShadow>
                        <sphereGeometry
                          args={[
                            0.075,
                            20,
                            14,
                            0,
                            Math.PI * 2,
                            0,
                            Math.PI * 0.5,
                          ]}
                        />
                        <meshStandardMaterial
                          color={metal}
                          metalness={0.9}
                          roughness={0.2}
                        />
                      </mesh>
                    </group>
                  )}

                  {/* DEŠINĖ RANKA (side === 1): Ginklas */}
                  {side === 1 && (
                    <group
                      position={[0, -0.02, 0.03]}
                      rotation={[Math.PI / 2 - 0.15, 0, 0]}
                    >
                      {/* WARRIOR – ILGAS PLIENINIS KARDAS */}
                      {isWarrior && (
                        <group position={[0, 0.12, 0]}>
                          <mesh
                            geometry={geometries.swordBlade}
                            position={[0, 0.42, 0]}
                            castShadow
                          >
                            <meshPhysicalMaterial
                              color="#dce4ec"
                              metalness={0.94}
                              roughness={0.16}
                              clearcoat={0.4}
                            />
                          </mesh>
                          {/* Kryžmė */}
                          <mesh position={[0, 0.02, 0]} castShadow>
                            <boxGeometry args={[0.24, 0.026, 0.042]} />
                            <meshStandardMaterial
                              color={metal}
                              metalness={0.88}
                              roughness={0.22}
                            />
                          </mesh>
                          {/* Rankena */}
                          <mesh position={[0, -0.08, 0]} castShadow>
                            <cylinderGeometry args={[0.021, 0.024, 0.18, 14]} />
                            <meshStandardMaterial
                              color="#382014"
                              roughness={0.78}
                            />
                          </mesh>
                          {/* Buožė */}
                          <mesh position={[0, -0.18, 0]} castShadow>
                            <dodecahedronGeometry args={[0.036, 0]} />
                            <meshStandardMaterial
                              color={metal}
                              metalness={0.88}
                              roughness={0.22}
                            />
                          </mesh>
                        </group>
                      )}

                      {/* ROGUE – LENKTAS DURKLAS */}
                      {isRogue && (
                        <group position={[0, 0.08, 0]}>
                          <mesh
                            geometry={geometries.swordBlade}
                            scale={[0.72, 0.48, 0.85]}
                            position={[0, 0.2, 0]}
                            castShadow
                          >
                            <meshPhysicalMaterial
                              color="#b8c4cc"
                              metalness={0.92}
                              roughness={0.2}
                            />
                          </mesh>
                          <mesh position={[0, 0.01, 0]}>
                            <boxGeometry args={[0.12, 0.02, 0.03]} />
                            <meshStandardMaterial
                              color="#2c3e50"
                              metalness={0.8}
                              roughness={0.3}
                            />
                          </mesh>
                          <mesh position={[0, -0.06, 0]}>
                            <cylinderGeometry args={[0.018, 0.021, 0.12, 12]} />
                            <meshStandardMaterial
                              color="#24160e"
                              roughness={0.85}
                            />
                          </mesh>
                        </group>
                      )}

                      {/* WIZARD – SENOVINĖ MAGO LAZDA */}
                      {isWizard && (
                        <group
                          position={[0, 0, 0]}
                          rotation={[0.25, 0, -0.1]}
                        >
                          {/* 1. Lenktas medžio kotas */}
                          <mesh castShadow receiveShadow>
                            <tubeGeometry
                              args={[
                                new THREE.CatmullRomCurve3([
                                  new THREE.Vector3(0, -0.28, 0),
                                  new THREE.Vector3(0.012, 0.12, 0.015),
                                  new THREE.Vector3(-0.01, 0.56, 0.025),
                                  new THREE.Vector3(0.015, 0.96, 0.01),
                                ]),
                                28,
                                0.022,
                                12,
                                false,
                              ]}
                            />
                            <meshStandardMaterial
                              color="#3d2414"
                              roughness={0.76}
                              metalness={0.05}
                            />
                          </mesh>

                          {/* 2. Metaliniai apkaustai ant koto */}
                          <mesh
                            position={[0.008, 0.04, 0.014]}
                            rotation={[0.1, 0, -0.05]}
                            castShadow
                          >
                            <cylinderGeometry args={[0.028, 0.03, 0.055, 16]} />
                            <meshStandardMaterial
                              color={metal}
                              metalness={0.88}
                              roughness={0.22}
                            />
                          </mesh>

                          <mesh
                            position={[0.005, 0.88, 0.016]}
                            rotation={[-0.08, 0, 0.05]}
                            castShadow
                          >
                            <cylinderGeometry
                              args={[0.032, 0.027, 0.065, 16]}
                            />
                            <meshStandardMaterial
                              color={metal}
                              metalness={0.88}
                              roughness={0.22}
                            />
                          </mesh>

                          {/* 3. Lenktos šakos / gnybtai, apgaubiantys kristalą */}
                          {[-1, 1].map((side) => (
                            <mesh key={side} castShadow receiveShadow>
                              <tubeGeometry
                                args={[
                                  new THREE.CatmullRomCurve3([
                                    new THREE.Vector3(0.01, 0.91, 0.012),
                                    new THREE.Vector3(side * 0.095, 1.02, 0.02),
                                    new THREE.Vector3(
                                      side * 0.115,
                                      1.18,
                                      0.005,
                                    ),
                                    new THREE.Vector3(
                                      side * 0.045,
                                      1.31,
                                      -0.01,
                                    ),
                                  ]),
                                  20,
                                  0.014,
                                  10,
                                  false,
                                ]}
                              />
                              <meshStandardMaterial
                                color="#4a2c18"
                                roughness={0.72}
                                metalness={0.08}
                              />
                            </mesh>
                          ))}

                          {/* 4. Kristalas centre (pailgas, su švytinčia aura) */}
                          <group position={[0.015, 1.14, 0.01]}>
                            <mesh
                              ref={orbRef}
                              scale={[0.78, 1.35, 0.78]}
                              castShadow
                            >
                              <octahedronGeometry args={[0.085, 0]} />
                              <meshPhysicalMaterial
                                color="#9ef0ff"
                                emissive="#1e90ff"
                                emissiveIntensity={2.3}
                                roughness={0.08}
                                metalness={0.15}
                                clearcoat={0.8}
                              />
                            </mesh>

                            {/* Švelnus energijos žiedas / aura aplink kristalą */}
                            <mesh rotation={[Math.PI / 2.4, 0.2, 0]}>
                              <torusGeometry args={[0.105, 0.006, 8, 28]} />
                              <meshBasicMaterial
                                color="#7be0ff"
                                transparent
                                opacity={0.55}
                              />
                            </mesh>

                            <pointLight
                              position={[0, 0, 0.04]}
                              color="#4db8ff"
                              intensity={0.85}
                              distance={2.8}
                            />
                          </group>
                        </group>
                      )}

                      {/* CLERIC – ŠVENTOJI KUOKA (MACE) */}
                      {isCleric && (
                        <group position={[0, -0.22, 0]}>
                          <mesh position={[0, 0.26, 0]} castShadow>
                            <cylinderGeometry args={[0.022, 0.026, 0.68, 14]} />
                            <meshStandardMaterial
                              color="#593a22"
                              roughness={0.65}
                            />
                          </mesh>
                          {/* Metalinė galva */}
                          <mesh position={[0, 0.62, 0]} castShadow>
                            <cylinderGeometry args={[0.048, 0.036, 0.14, 12]} />
                            <meshStandardMaterial
                              color={metal}
                              metalness={0.9}
                              roughness={0.2}
                            />
                          </mesh>
                          {/* Spinduliuojantis šventasis akmuo */}
                          <mesh ref={orbRef} position={[0, 0.72, 0]}>
                            <octahedronGeometry args={[0.055, 0]} />
                            <meshPhysicalMaterial
                              color="#fff5c0"
                              emissive="#ffbe3b"
                              emissiveIntensity={1.8}
                              roughness={0.15}
                            />
                          </mesh>
                        </group>
                      )}

                      {/* BARD – RENESANSO LIUTNĖ */}
                      {isBard && (
                        <group
                          position={[0.04, 0.08, 0.05]}
                          rotation={[0.5, -0.4, -0.35]}
                        >
                          {/* Kriaušės formos korpusas */}
                          <mesh scale={[0.14, 0.19, 0.068]} castShadow>
                            <sphereGeometry args={[1, 24, 20]} />
                            <meshStandardMaterial
                              color="#875029"
                              roughness={0.42}
                              metalness={0.08}
                            />
                          </mesh>
                          {/* Rezonatorius */}
                          <mesh position={[0, -0.02, 0.066]}>
                            <ringGeometry args={[0.025, 0.036, 24]} />
                            <meshStandardMaterial
                              color={metal}
                              metalness={0.8}
                              roughness={0.25}
                            />
                          </mesh>
                          {/* Grifas */}
                          <mesh position={[0, 0.25, 0]} castShadow>
                            <boxGeometry args={[0.034, 0.3, 0.028]} />
                            <meshStandardMaterial
                              color="#4a2b18"
                              roughness={0.65}
                            />
                          </mesh>
                          {/* Lenkta galvutė */}
                          <mesh
                            position={[0, 0.41, -0.025]}
                            rotation={[-0.75, 0, 0]}
                            castShadow
                          >
                            <boxGeometry args={[0.036, 0.08, 0.024]} />
                            <meshStandardMaterial
                              color="#4a2b18"
                              roughness={0.65}
                            />
                          </mesh>
                        </group>
                      )}
                    </group>
                  )}
                </group>
              </group>
            </group>
          ))}

          {/* =========================
              KAKLAS IR REALISTINĖ GALVA
          ========================= */}
          <mesh position={[0, 0.58, 0.01]} castShadow receiveShadow>
            <cylinderGeometry args={[0.056, 0.068, 0.13, 18]} />
            <meshStandardMaterial color={skinShadow} roughness={0.72} />
          </mesh>

          <group ref={headRef} position={[0, 0.72, 0.015]}>
            {/* Kaukolė / veidas */}
            <mesh geometry={geometries.head} castShadow receiveShadow>
              <meshPhysicalMaterial
                color={skinColor}
                roughness={0.66}
                metalness={0.02}
                sheen={0.25}
                sheenColor="#f2b8a2"
              />
            </mesh>

            {/* Nosies nugarėlė ir galiukas */}
            <mesh
              position={[0, -0.005, 0.104]}
              rotation={[-0.22, 0, 0]}
              castShadow
            >
              <coneGeometry args={[0.017, 0.052, 12]} />
              <meshStandardMaterial color={skinShadow} roughness={0.68} />
            </mesh>

            {/* Lūpos */}
            <mesh position={[0, -0.054, 0.092]} scale={[0.028, 0.008, 0.014]}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshStandardMaterial color="#b06b5c" roughness={0.55} />
            </mesh>

            {/* Ausys */}
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * 0.095, 0.005, -0.005]}
                rotation={[0, side * 0.25, 0]}
                scale={[0.018, 0.036, 0.022]}
                castShadow
              >
                <sphereGeometry args={[1, 14, 14]} />
                <meshStandardMaterial color={skinShadow} roughness={0.7} />
              </mesh>
            ))}

            {/* Akys ir antakiai */}
            {[-1, 1].map((side) => (
              <group key={side}>
                {/* Akiduobė / akis */}
                <group position={[side * 0.036, 0.018, 0.088]}>
                  <mesh scale={[0.021, 0.012, 0.012]}>
                    <sphereGeometry args={[1, 18, 14]} />
                    <meshStandardMaterial color="#f5efe6" roughness={0.2} />
                  </mesh>
                  <mesh position={[0, 0, 0.009]}>
                    <sphereGeometry args={[0.0075, 14, 14]} />
                    <meshStandardMaterial
                      color={isWizard ? "#2980b9" : "#3d2b1f"}
                      roughness={0.22}
                    />
                  </mesh>
                  <mesh position={[0.003, 0.003, 0.015]}>
                    <sphereGeometry args={[0.0028, 10, 10]} />
                    <meshBasicMaterial color="#ffffff" />
                  </mesh>
                </group>

                {/* Antakis */}
                <mesh
                  position={[side * 0.038, 0.038, 0.094]}
                  rotation={[0, side * -0.15, side * 0.08]}
                >
                  <boxGeometry args={[0.036, 0.008, 0.01]} />
                  <meshStandardMaterial color="#3b2618" roughness={0.85} />
                </mesh>
              </group>
            ))}

            {/* =========================
                GALVOS APDANGALAI IR PLAUKAI PAGAL KLASĘ
            ========================= */}
            {/* WARRIOR: Plieninis šalmas su nosies apsauga */}
            {isWarrior && (
              <group position={[0, 0.035, -0.005]}>
                <mesh scale={[0.106, 0.112, 0.118]} castShadow receiveShadow>
                  <sphereGeometry
                    args={[1, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.56]}
                  />
                  <meshPhysicalMaterial
                    color="#7f8b94"
                    metalness={0.92}
                    roughness={0.22}
                    clearcoat={0.35}
                  />
                </mesh>
                {/* Šalmo briauna */}
                <mesh
                  position={[0, 0.01, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                  castShadow
                >
                  <torusGeometry args={[0.108, 0.01, 8, 28]} />
                  <meshStandardMaterial
                    color={metal}
                    metalness={0.9}
                    roughness={0.22}
                  />
                </mesh>
                {/* Nosies apsauga (nasal bar) */}
                <mesh position={[0, -0.025, 0.114]} castShadow>
                  <boxGeometry args={[0.014, 0.075, 0.012]} />
                  <meshStandardMaterial
                    color={metal}
                    metalness={0.9}
                    roughness={0.22}
                  />
                </mesh>
              </group>
            )}

            {/* ROGUE: Gilus odinis / medžiaginis kapišonas */}
            {isRogue && (
              <group position={[0, 0.025, -0.012]}>
                <mesh scale={[0.112, 0.125, 0.126]} castShadow receiveShadow>
                  <sphereGeometry
                    args={[1, 24, 20, 0, Math.PI * 2, 0, Math.PI * 0.72]}
                  />
                  <meshStandardMaterial
                    color={dark}
                    roughness={0.9}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              </group>
            )}

            {/* WIZARD: Aukšta smaili skrybėlė */}
            {isWizard && (
              <group position={[0, 0.085, -0.01]} rotation={[-0.1, 0, 0]}>
                {/* Plačiakraštis brylius */}
                <mesh scale={[1, 0.08, 1.05]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.23, 0.24, 0.12, 28]} />
                  <meshStandardMaterial color={dark} roughness={0.86} />
                </mesh>
                {/* Kūgis */}
                <mesh
                  position={[0, 0.18, -0.015]}
                  rotation={[-0.12, 0, 0]}
                  castShadow
                >
                  <coneGeometry args={[0.115, 0.36, 24]} />
                  <meshStandardMaterial color={color} roughness={0.82} />
                </mesh>
                {/* Auksinė juosta */}
                <mesh position={[0, 0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.114, 0.01, 8, 24]} />
                  <meshStandardMaterial
                    color={metal}
                    metalness={0.88}
                    roughness={0.22}
                  />
                </mesh>
              </group>
            )}

            {/* CLERIC: Šventiko diadema ir tvarkingi plaukai */}
            {isCleric && (
              <group>
                <mesh
                  position={[0, 0.045, -0.012]}
                  scale={[0.102, 0.1, 0.112]}
                  castShadow
                >
                  <sphereGeometry
                    args={[1, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.6]}
                  />
                  <meshStandardMaterial color="#5c4028" roughness={0.85} />
                </mesh>
                <mesh
                  position={[0, 0.055, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                  castShadow
                >
                  <torusGeometry args={[0.104, 0.008, 8, 28]} />
                  <meshStandardMaterial
                    color={metal}
                    metalness={0.92}
                    roughness={0.18}
                  />
                </mesh>
              </group>
            )}

            {/* BARD: Beretė su plunksna */}
            {isBard && (
              <group>
                <mesh
                  position={[0, 0.045, -0.012]}
                  scale={[0.102, 0.1, 0.112]}
                  castShadow
                >
                  <sphereGeometry
                    args={[1, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.6]}
                  />
                  <meshStandardMaterial color="#4a2e1b" roughness={0.85} />
                </mesh>
                <mesh
                  position={[0.02, 0.095, -0.01]}
                  rotation={[0.05, 0, -0.22]}
                  scale={[0.125, 0.038, 0.13]}
                  castShadow
                >
                  <sphereGeometry args={[1, 24, 16]} />
                  <meshStandardMaterial color={color} roughness={0.82} />
                </mesh>
                {/* Plunksna */}
                <mesh
                  position={[0.11, 0.15, -0.02]}
                  rotation={[0.1, 0.2, -0.45]}
                  castShadow
                >
                  <coneGeometry args={[0.014, 0.16, 8]} />
                  <meshStandardMaterial color="#f5f0e6" roughness={0.7} />
                </mesh>
              </group>
            )}
          </group>
        </group>
      </group>

      {/* =========================
          VARDAS IR KLASĖ
      ========================= */}
      <Nameplate
        rows={nameplateRows}
        style={PLAYER_PLATE_STYLE}
        position={[0, 1.98, 0]}
        distanceFactor={12}
      />
    </group>
  );
}
