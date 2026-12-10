"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Nameplate, type NameplateRow } from "@/components/nameplate";
import {
  useGameStore,
  type MonsterData,
  type MonsterType,
} from "@/lib/game-store";

export type { MonsterData, MonsterType };

const MONSTER_COLORS: Record<
  MonsterType,
  { body: string; accent: string; eye: string }
> = {
  Goblin: { body: "#4f772d", accent: "#2d441b", eye: "#ffbe0b" },
  Wolf: { body: "#5c677d", accent: "#33415c", eye: "#ff4d6d" },
  Skeleton: { body: "#e5e5e5", accent: "#9aa0a6", eye: "#00f5d4" },
  Orc: { body: "#386641", accent: "#5a7d42", eye: "#e63946" },
  Golem: { body: "#6c757d", accent: "#495057", eye: "#ff9f1c" },
};

const MONSTER_PLATE_STYLE = {
  bg: "rgba(0,0,0,0.75)",
  radius: 4,
  padX: 8,
  padY: 2,
  gap: 2,
};

function createLatheProfile(points: [number, number][], segments = 22) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Monstras atvaizduojamas pagal ID. Nekintantys duomenys (vardas, tipas, lygis,
 * maksimalus HP) nuskaitomi vieną kartą, o kintantys (padėtis, HP, ataka) –
 * kiekviename kadre tiesiai iš „store“, kad niekada nenaudotume pasenusių props.
 */
export function MonsterMesh({
  monsterId,
  isSelected,
  onSelect,
}: {
  monsterId: string;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
}) {
  const [monster] = useState<MonsterData>(
    () => useGameStore.getState().monsters[monsterId],
  );
  const [initialPosition] = useState<[number, number, number]>(() => [
    monster.x,
    0,
    monster.z,
  ]);
  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const hp = useGameStore((s) => s.monsters[monsterId]?.hp ?? monster.hp);
  const isDead = useGameStore((s) =>
    Boolean(s.monsters[monsterId]?.isDead),
  );

  const frontLeftRef = useRef<THREE.Group>(null);
  const frontRightRef = useRef<THREE.Group>(null);
  const backLeftRef = useRef<THREE.Group>(null);
  const backRightRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  const weaponRef = useRef<THREE.Group>(null);

  const walkPhaseRef = useRef(0);
  const smoothMoveRef = useRef(0);

  const leapTimerRef = useRef(0);
  const leapCooldownRef = useRef(0.8);
  const attackTimerRef = useRef(0);
  const prevAttackTriggerRef = useRef(monster.attackTrigger);

  // Žalos gavimo (hit) būsena
  const prevHpRef = useRef(monster.hp);
  const hitTimerRef = useRef(0);
  const hitFlashColor = useMemo(() => new THREE.Color("#ff6b6b"), []);
  const tempColor = useMemo(() => new THREE.Color(), []);
  const originalColorsRef = useRef<Map<THREE.MeshStandardMaterial, THREE.Color>>(
    new Map(),
  );

  // Mirties / griuvimo animacijos būsena (0 = gyvas, 1 = nugriuvęs ir išnykęs)
  const deathProgressRef = useRef(0);
  const isDyingFlag = isDead || hp <= 0;

  const palette = MONSTER_COLORS[monster.type] || MONSTER_COLORS.Goblin;
  const isWolf = monster.type === "Wolf";
  const isGolem = monster.type === "Golem";
  const isSkeleton = monster.type === "Skeleton";
  const isOrc = monster.type === "Orc";
  const isGoblin = monster.type === "Goblin";

  const geometries = useMemo(() => {
    const humanoidTorso = createLatheProfile(
      [
        [0.0, 0.0],
        [0.16, 0.04],
        [0.15, 0.18],
        [0.21, 0.38],
        [0.24, 0.56],
        [0.19, 0.66],
        [0.08, 0.72],
        [0.0, 0.72],
      ],
      24,
    );
    humanoidTorso.scale(
      isGolem ? 1.42 : isOrc ? 1.28 : isSkeleton ? 0.85 : 1.05,
      isGolem ? 1.15 : isGoblin ? 0.82 : 1.0,
      isGolem ? 1.15 : isOrc ? 1.05 : 0.82,
    );

    const wolfBody = createLatheProfile(
      [
        [0.0, 0.0],
        [0.13, 0.06],
        [0.17, 0.24],
        [0.16, 0.48],
        [0.12, 0.66],
        [0.0, 0.7],
      ],
      22,
    );
    wolfBody.rotateX(Math.PI / 2);
    wolfBody.scale(0.95, 1.05, 1.0);

    const head = createLatheProfile(
      [
        [0.0, -0.11],
        [0.06, -0.09],
        [0.11, -0.03],
        [0.125, 0.04],
        [0.105, 0.11],
        [0.05, 0.14],
        [0.0, 0.15],
      ],
      22,
    );

    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.06, -0.16),
      new THREE.Vector3(0, -0.16, -0.34),
      new THREE.Vector3(0, -0.1, -0.48),
    ]);
    const tail = new THREE.TubeGeometry(tailCurve, 18, 0.032, 10, false);

    const clubCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.25, 0),
      new THREE.Vector3(0.01, 0.05, 0.01),
      new THREE.Vector3(-0.01, 0.34, 0.015),
    ]);
    const club = new THREE.TubeGeometry(clubCurve, 16, 0.042, 10, false);

    return {
      humanoidTorso,
      wolfBody,
      head,
      tail,
      club,
    };
  }, [isGolem, isOrc, isSkeleton, isGoblin]);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  // Išsaugome pradines medžiagų spalvas hit blyksniui
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const map = originalColorsRef.current;
    map.clear();
    body.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        if (!obj.material.emissive || obj.material.emissiveIntensity === 0) {
          map.set(obj.material, obj.material.color.clone());
        }
      }
    });
  }, [monster.type]);

  // Stebime HP sumažėjimą
  useEffect(() => {
    if (hp < prevHpRef.current && !isDyingFlag) {
      hitTimerRef.current = 0.28;
    }
    prevHpRef.current = hp;
  }, [hp, isDyingFlag]);

  // Jei monstras atgimsta, atstatome mirties progresą
  useEffect(() => {
    if (!isDyingFlag) {
      deathProgressRef.current = 0;
    }
  }, [isDyingFlag]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    const body = bodyRef.current;
    if (!group || !body) return;

    const live = useGameStore.getState().monsters[monsterId] ?? monster;
    const liveDying = Boolean(live.isDead || live.hp <= 0);
    group.visible = !(live.isDead && deathProgressRef.current >= 1);

    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const lerp = Math.min(1, dt * 10);

    // Žalos gavimo (hit) laikmatis ir blyksnis
    if (hitTimerRef.current > 0) {
      hitTimerRef.current = Math.max(0, hitTimerRef.current - dt);
    }
    const hitT = hitTimerRef.current > 0 ? hitTimerRef.current / 0.28 : 0;
    const hitBounce = Math.sin(hitT * Math.PI);

    originalColorsRef.current.forEach((baseColor, mat) => {
      if (hitBounce > 0.001) {
        tempColor.copy(baseColor).lerp(hitFlashColor, hitBounce * 0.65);
        mat.color.copy(tempColor);
      } else if (!mat.color.equals(baseColor)) {
        mat.color.copy(baseColor);
      }
    });

    // Mirties / griuvimo eiga
    if (liveDying) {
      deathProgressRef.current = Math.min(1, deathProgressRef.current + dt * 0.95);
    } else if (deathProgressRef.current > 0) {
      deathProgressRef.current = Math.max(0, deathProgressRef.current - dt * 2);
    }

    const d = deathProgressRef.current;
    const fallEase = 1 - Math.pow(1 - Math.min(1, d / 0.72), 3);
    const sinkEase = d > 0.65 ? (d - 0.65) / 0.35 : 0;

    // Paleidžiame ataką, kai pasikeičia monster.attackTrigger
    if (live.attackTrigger !== prevAttackTriggerRef.current) {
      prevAttackTriggerRef.current = live.attackTrigger;
      if (!liveDying && live.attackTrigger !== undefined) {
        attackTimerRef.current = 0.55;
      }
    }

    const distToTarget = Math.hypot(
      live.targetX - live.x,
      live.targetZ - live.z,
    );
    const isMoving = !liveDying && distToTarget > 0.15;

    leapCooldownRef.current = Math.max(0, leapCooldownRef.current - dt);
    if (
      !isDyingFlag &&
      leapTimerRef.current <= 0 &&
      leapCooldownRef.current <= 0 &&
      !isGolem &&
      ((isMoving && distToTarget > 0.8 && distToTarget < 2.8) ||
        (isWolf && isMoving && Math.sin(time * 2.7) > 0.96))
    ) {
      leapTimerRef.current = 0.55;
      leapCooldownRef.current = isWolf ? 1.4 : 2.2;
    }

    if (leapTimerRef.current > 0) {
      leapTimerRef.current = Math.max(0, leapTimerRef.current - dt);
    }
    if (attackTimerRef.current > 0) {
      attackTimerRef.current = Math.max(0, attackTimerRef.current - dt);
    }

    const leapT = leapTimerRef.current > 0 ? 1 - leapTimerRef.current / 0.55 : 0;
    const leapArc = leapTimerRef.current > 0 ? Math.sin(leapT * Math.PI) : 0;
    const leapHeight = (isWolf ? 0.36 : isGoblin ? 0.32 : 0.24) * leapArc;

    let attackSwing = 0;
    let attackLunge = 0;
    if (attackTimerRef.current > 0) {
      const aT = 1 - attackTimerRef.current / 0.55;
      if (aT < 0.35) {
        const k = aT / 0.35;
        attackSwing = -0.85 * k;
        attackLunge = -0.06 * k;
      } else if (aT < 0.75) {
        const k = (aT - 0.35) / 0.4;
        attackSwing = THREE.MathUtils.lerp(-0.85, 1.15, k);
        attackLunge = THREE.MathUtils.lerp(-0.06, 0.22, k);
      } else {
        const k = (aT - 0.75) / 0.25;
        attackSwing = THREE.MathUtils.lerp(1.15, 0, k);
        attackLunge = THREE.MathUtils.lerp(0.22, 0, k);
      }
    }

    const forwardX = Math.sin(live.rotationY);
    const forwardZ = Math.cos(live.rotationY);
    const knockbackOffset = -hitBounce * 0.16;
    const extraOffset = leapArc * 0.28 + attackLunge + knockbackOffset;

    group.position.x = THREE.MathUtils.lerp(
      group.position.x,
      live.x + forwardX * extraOffset,
      lerp,
    );
    group.position.z = THREE.MathUtils.lerp(
      group.position.z,
      live.z + forwardZ * extraOffset,
      lerp,
    );

    const rotDiff = Math.atan2(
      Math.sin(live.rotationY - group.rotation.y),
      Math.cos(live.rotationY - group.rotation.y),
    );
    group.rotation.y += rotDiff * lerp;

    smoothMoveRef.current = THREE.MathUtils.lerp(
      smoothMoveRef.current,
      isMoving ? 1 : 0,
      dt * 8,
    );
    const move = smoothMoveRef.current;

    const speedRate = isWolf ? 13 : isGoblin ? 11 : isGolem ? 6 : 9;
    walkPhaseRef.current += dt * (1.8 + move * speedRate);
    const phase = walkPhaseRef.current;

    if (isWolf) {
      const aliveY =
        0.54 +
        leapHeight +
        Math.abs(Math.sin(phase)) * 0.065 * move * (1 - leapArc) +
        Math.sin(time * 2.4) * 0.015 * (1 - move);

      body.position.y = THREE.MathUtils.lerp(aliveY, 0.16, fallEase) - sinkEase * 0.14;
      body.rotation.x =
        THREE.MathUtils.lerp(body.rotation.x, move * 0.14, dt * 8) -
        leapArc * 0.22 +
        attackLunge * 0.9 -
        hitBounce * 0.14;
      body.rotation.z =
        fallEase * (Math.PI * 0.45) + hitBounce * 0.12;

      if (
        frontLeftRef.current &&
        frontRightRef.current &&
        backLeftRef.current &&
        backRightRef.current
      ) {
        const swing = Math.sin(phase) * 0.65 * move;
        const jumpFront = -leapArc * 0.65 - Math.max(0, attackSwing) * 0.45;
        const jumpBack = leapArc * 0.55;

        frontLeftRef.current.rotation.x =
          THREE.MathUtils.lerp(swing * (1 - leapArc) + jumpFront, -0.4, fallEase);
        frontRightRef.current.rotation.x =
          THREE.MathUtils.lerp(-swing * (1 - leapArc) + jumpFront, -0.35, fallEase);
        backLeftRef.current.rotation.x =
          THREE.MathUtils.lerp(-swing * (1 - leapArc) + jumpBack, 0.35, fallEase);
        backRightRef.current.rotation.x =
          THREE.MathUtils.lerp(swing * (1 - leapArc) + jumpBack, 0.4, fallEase);
      }

      if (tailRef.current) {
        tailRef.current.rotation.y =
          Math.sin(time * (4 + move * 8)) * 0.35 * (1 - fallEase);
      }
    } else {
      const scaleY = isGoblin ? 0.78 : isGolem ? 1.25 : isOrc ? 1.12 : 1.0;
      const basePelvisY = 0.68 * scaleY;

      const aliveY =
        basePelvisY +
        leapHeight +
        Math.abs(Math.sin(phase)) * (isGolem ? 0.04 : 0.075) * move * (1 - leapArc) +
        Math.sin(time * 2.3) * 0.02 * (1 - move);

      body.position.y = THREE.MathUtils.lerp(aliveY, 0.22, fallEase) - sinkEase * 0.18;
      body.rotation.x = THREE.MathUtils.lerp(
        (isGoblin ? 0.22 : isOrc ? 0.12 : 0.04) +
          move * 0.1 +
          attackLunge * 1.1 -
          leapArc * 0.12 -
          hitBounce * 0.18,
        -Math.PI * 0.46,
        fallEase,
      );
      body.rotation.z =
        Math.sin(phase) * 0.04 * move * (1 - fallEase) +
        fallEase * 0.18 +
        hitBounce * 0.14;

      if (frontLeftRef.current && frontRightRef.current) {
        const legSwing = Math.sin(phase) * 0.62 * move * (1 - leapArc);
        frontLeftRef.current.rotation.x =
          THREE.MathUtils.lerp(legSwing + leapArc * 0.35, 0.35, fallEase);
        frontRightRef.current.rotation.x =
          THREE.MathUtils.lerp(-legSwing - leapArc * 0.35, 0.25, fallEase);
      }

      if (backLeftRef.current && backRightRef.current) {
        const armSwing = -Math.sin(phase) * 0.45 * move * (1 - leapArc);
        backLeftRef.current.rotation.x =
          THREE.MathUtils.lerp(armSwing - leapArc * 0.4, -0.5, fallEase);
        backRightRef.current.rotation.x = THREE.MathUtils.lerp(
          -armSwing - 0.25 - leapArc * 0.45 - attackSwing + hitBounce * 0.25,
          -0.65,
          fallEase,
        );
      }
    }

    const baseScale = isGoblin ? 0.78 : isGolem ? 1.28 : isOrc ? 1.12 : 1.0;
    const deathScale = Math.max(0.001, 1 - sinkEase * 0.92);
    group.scale.setScalar(baseScale * deathScale);

    if (headRef.current) {
      headRef.current.rotation.y =
        Math.sin(time * 1.3) * 0.12 * (1 - fallEase) + hitBounce * 0.16;
      headRef.current.rotation.x =
        (-body.rotation.x * 0.5 + Math.sin(time * 2.1) * 0.03) * (1 - fallEase) +
        fallEase * 0.35 -
        hitBounce * 0.18;
    }

    if (weaponRef.current) {
      weaponRef.current.rotation.z =
        (Math.sin(time * 2.2) * 0.05 + attackSwing * 0.35 - hitBounce * 0.2) *
        (1 - fallEase);
    }
  });

  const hpPercent = Math.max(0, Math.min(100, (hp / monster.maxHp) * 100));
  const nameplateRows = useMemo<NameplateRow[]>(
    () => [
      {
        kind: "text",
        text: `Lv.${monster.level} ${monster.name}`,
        color: "#fda4af",
        size: 11,
        weight: 600,
      },
      {
        kind: "bar",
        pct: hpPercent,
        color: "#e11d48",
        trackColor: "#292524",
        width: 80,
        height: 6,
      },
    ],
    [monster.level, monster.name, hpPercent],
  );
  const scaleFactor = isGoblin ? 0.78 : isGolem ? 1.28 : isOrc ? 1.12 : 1.0;

  return (
    <group
      ref={groupRef}
      position={initialPosition}
      scale={scaleFactor}
      onClick={(e) => {
        e.stopPropagation();
        if (!isDyingFlag) {
          onSelect?.(monsterId);
        }
      }}
    >
      {/* Target Selection Ring */}
      {isSelected && !isDyingFlag && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[0.62, 0.78, 32]} />
          <meshBasicMaterial color="#ef233c" side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* =========================
          VILKAS (KETURKOJIS)
      ========================= */}
      {isWolf ? (
        <group ref={bodyRef} position={[0, 0.54, 0]}>
          <mesh geometry={geometries.wolfBody} position={[0, 0, -0.35]}>
            <meshStandardMaterial color={palette.body} roughness={0.78} />
          </mesh>

          <mesh position={[0, 0.14, 0.02]} scale={[0.11, 0.05, 0.34]}>
            <sphereGeometry args={[1, 16, 12]} />
            <meshStandardMaterial color={palette.accent} roughness={0.85} />
          </mesh>

          <mesh ref={tailRef} geometry={geometries.tail} position={[0, 0.06, -0.32]}>
            <meshStandardMaterial color={palette.accent} roughness={0.82} />
          </mesh>

          {[
            { ref: frontLeftRef, x: -0.13, z: 0.22 },
            { ref: frontRightRef, x: 0.13, z: 0.22 },
            { ref: backLeftRef, x: -0.13, z: -0.24 },
            { ref: backRightRef, x: 0.13, z: -0.24 },
          ].map((leg, idx) => (
            <group key={idx} ref={leg.ref} position={[leg.x, -0.04, leg.z]}>
              <mesh position={[0, -0.18, 0]}>
                <cylinderGeometry args={[0.048, 0.036, 0.36, 12]} />
                <meshStandardMaterial color={palette.accent} roughness={0.8} />
              </mesh>
              <mesh position={[0, -0.42, 0.03]} scale={[0.045, 0.035, 0.075]}>
                <sphereGeometry args={[1, 14, 10]} />
                <meshStandardMaterial color="#2b2d42" roughness={0.85} />
              </mesh>
            </group>
          ))}

          <group ref={headRef} position={[0, 0.12, 0.34]}>
            <mesh geometry={geometries.head} scale={[0.92, 0.85, 1.15]}>
              <meshStandardMaterial color={palette.body} roughness={0.75} />
            </mesh>

            <mesh position={[0, -0.02, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.068, 0.18, 14]} />
              <meshStandardMaterial color={palette.accent} roughness={0.78} />
            </mesh>

            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * 0.075, 0.14, -0.01]}
                rotation={[0.15, 0, side * -0.25]}
              >
                <coneGeometry args={[0.035, 0.12, 10]} />
                <meshStandardMaterial color={palette.accent} roughness={0.8} />
              </mesh>
            ))}

            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * 0.055, 0.035, 0.11]}>
                <sphereGeometry args={[0.018, 10, 10]} />
                <meshStandardMaterial
                  color={palette.eye}
                  emissive={palette.eye}
                  emissiveIntensity={1.4}
                />
              </mesh>
            ))}
          </group>
        </group>
      ) : (
        /* =========================
           DVIKOJAI MONSTRAI (GOBLIN, SKELETON, ORC, GOLEM)
        ========================= */
        <group ref={bodyRef} position={[0, 0.68, 0]}>
          <mesh scale={[1.1, 0.65, 0.85]}>
            <sphereGeometry args={[0.16, 18, 14]} />
            <meshStandardMaterial color={palette.accent} roughness={0.82} />
          </mesh>

          {[
            { ref: frontLeftRef, x: -0.13 },
            { ref: frontRightRef, x: 0.13 },
          ].map((leg, idx) => (
            <group key={idx} ref={leg.ref} position={[leg.x, -0.04, 0]}>
              <mesh position={[0, -0.16, 0]}>
                <cylinderGeometry
                  args={[
                    isSkeleton ? 0.032 : isGolem ? 0.11 : 0.072,
                    isSkeleton ? 0.026 : isGolem ? 0.095 : 0.058,
                    0.32,
                    14,
                  ]}
                />
                <meshStandardMaterial color={palette.accent} roughness={0.82} />
              </mesh>
              <mesh position={[0, -0.34, 0]}>
                <cylinderGeometry
                  args={[
                    isSkeleton ? 0.026 : isGolem ? 0.095 : 0.055,
                    isSkeleton ? 0.022 : isGolem ? 0.085 : 0.045,
                    0.3,
                    14,
                  ]}
                />
                <meshStandardMaterial color={palette.body} roughness={0.8} />
              </mesh>
              <mesh position={[0, -0.52, 0.03]} scale={[0.075, 0.045, 0.13]}>
                <sphereGeometry args={[1, 14, 10]} />
                <meshStandardMaterial color={palette.accent} roughness={0.88} />
              </mesh>
            </group>
          ))}

          <mesh geometry={geometries.humanoidTorso} position={[0, 0.02, 0]}>
            <meshStandardMaterial
              color={palette.body}
              roughness={isGolem ? 0.9 : 0.76}
            />
          </mesh>

          {isGolem &&
            [-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * 0.34, 0.56, 0]}
                rotation={[0.2, 0, side * -0.25]}
              >
                <dodecahedronGeometry args={[0.19, 0]} />
                <meshStandardMaterial color={palette.accent} roughness={0.92} />
              </mesh>
            ))}

          {[
            { ref: backLeftRef, side: -1 },
            { ref: backRightRef, side: 1 },
          ].map((arm) => (
            <group
              key={arm.side}
              ref={arm.ref}
              position={[arm.side * (isGolem ? 0.36 : 0.25), 0.56, 0]}
            >
              <mesh
                position={[arm.side * 0.03, -0.18, 0]}
                rotation={[0, 0, arm.side * -0.12]}
              >
                <cylinderGeometry
                  args={[
                    isSkeleton ? 0.028 : isGolem ? 0.095 : 0.062,
                    isSkeleton ? 0.022 : isGolem ? 0.082 : 0.05,
                    0.34,
                    14,
                  ]}
                />
                <meshStandardMaterial color={palette.body} roughness={0.8} />
              </mesh>

              <mesh position={[arm.side * 0.04, -0.38, 0.02]}>
                <sphereGeometry
                  args={[isGolem ? 0.11 : isSkeleton ? 0.042 : 0.065, 14, 12]}
                />
                <meshStandardMaterial color={palette.accent} roughness={0.82} />
              </mesh>

              {arm.side === 1 && !isGolem && (
                <group
                  ref={weaponRef}
                  position={[0.04, -0.38, 0.06]}
                  rotation={[Math.PI / 2 - 0.25, 0, 0]}
                >
                  <mesh geometry={geometries.club} position={[0, 0.16, 0]}>
                    <meshStandardMaterial color="#4a3222" roughness={0.88} />
                  </mesh>
                  {isOrc && (
                    <mesh position={[0, 0.36, 0]}>
                      <dodecahedronGeometry args={[0.09, 0]} />
                      <meshStandardMaterial color="#3a281c" roughness={0.9} />
                    </mesh>
                  )}
                </group>
              )}
            </group>
          ))}

          <group ref={headRef} position={[0, 0.84, 0.02]}>
            <mesh geometry={geometries.head}>
              <meshStandardMaterial
                color={palette.body}
                roughness={isGolem ? 0.9 : 0.72}
              />
            </mesh>

            {(isGoblin || isOrc) &&
              [-1, 1].map((side) => (
                <mesh
                  key={side}
                  position={[side * 0.13, 0.02, -0.01]}
                  rotation={[0, 0, side * (isGoblin ? -1.1 : -0.55)]}
                >
                  <coneGeometry args={[0.032, isGoblin ? 0.14 : 0.08, 10]} />
                  <meshStandardMaterial color={palette.accent} roughness={0.78} />
                </mesh>
              ))}

            {isOrc &&
              [-1, 1].map((side) => (
                <mesh
                  key={side}
                  position={[side * 0.048, -0.06, 0.11]}
                  rotation={[0.2, 0, 0]}
                >
                  <coneGeometry args={[0.015, 0.06, 8]} />
                  <meshStandardMaterial color="#f1faee" roughness={0.4} />
                </mesh>
              ))}

            <mesh
              position={[0, -0.01, 0.125]}
              rotation={[-0.25, 0, 0]}
              scale={[isGoblin ? 1.35 : 0.85, 1, 1.2]}
            >
              <coneGeometry args={[0.025, 0.065, 10]} />
              <meshStandardMaterial color={palette.accent} roughness={0.78} />
            </mesh>

            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * 0.048, 0.025, 0.105]}>
                <sphereGeometry args={[0.02, 10, 10]} />
                <meshStandardMaterial
                  color={palette.eye}
                  emissive={palette.eye}
                  emissiveIntensity={1.4}
                />
              </mesh>
            ))}
          </group>
        </group>
      )}

      {/* Monster Nameplate & HP Bar */}
      {!isDyingFlag && (
        <Nameplate
          rows={nameplateRows}
          style={MONSTER_PLATE_STYLE}
          position={[0, 2.05, 0]}
          scaleCompensation={1 / scaleFactor}
        />
      )}
    </group>
  );
}
