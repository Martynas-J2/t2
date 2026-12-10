"use client";

import { memo, useEffect, useMemo, useRef, useState, type ElementRef } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

import { useGameStore, type DamageNumber } from "@/lib/game-store";
import { CENTRAL_MARKET } from "@/lib/world-config";
import { Nameplate, type NameplateRow } from "@/components/nameplate";
import { PlayerMesh } from "@/components/player-mesh";
import { MonsterMesh } from "@/components/monster-mesh";
import { NpcShopMesh, type NpcShopData } from "@/components/NpcShopMesh";

function MoveIndicator() {
  const moveIndicator = useGameStore((s) => s.moveIndicator);
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    if (!meshRef.current || !moveIndicator) return;
    const age = (Date.now() - moveIndicator.time) / 1000;
    if (age > 1.2) {
      meshRef.current.visible = false;
      return;
    }
    meshRef.current.visible = true;
    const scale = 1 + Math.sin(age * 8) * 0.15;
    meshRef.current.scale.set(scale, scale, 1);
  });

  if (!moveIndicator) return null;

  return (
    <mesh
      ref={meshRef}
      position={[moveIndicator.x, 0.04, moveIndicator.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[0.25, 0.42, 24]} />
      <meshBasicMaterial color="#ffd166" side={THREE.DoubleSide} />
    </mesh>
  );
}

const DAMAGE_NUMBER_VISIBLE_MS = 950;

function DamageNumbers() {
  const damageNumbers = useGameStore((s) => s.damageNumbers);
  const [now, setNow] = useState(() => Date.now());
  const hasNumbers = damageNumbers.length > 0;

  useEffect(() => {
    if (!hasNumbers) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [hasNumbers]);

  const active = damageNumbers.filter(
    (n) => now - n.createdAt < DAMAGE_NUMBER_VISIBLE_MS,
  );

  return (
    <>
      {active.map((d) => (
        <DamageNumberView key={d.id} damageNumber={d} />
      ))}
    </>
  );
}

const HIT_DAMAGE_STYLE = {
  bg: "rgba(76,5,25,0.8)",
  border: "rgba(251,113,133,0.5)",
  radius: 999,
  padX: 10,
  padY: 2,
  gap: 0,
};
const SKILL_DAMAGE_STYLE = {
  bg: "rgba(69,26,3,0.85)",
  border: "rgba(252,211,77,0.7)",
  radius: 999,
  padX: 10,
  padY: 2,
  gap: 0,
};

function DamageNumberView({ damageNumber: d }: { damageNumber: DamageNumber }) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const state = useGameStore.getState();
    const target = d.monsterId
      ? state.monsters[d.monsterId]
      : d.playerId
        ? state.players[d.playerId]
        : null;
    if (!target) return;
    const factor = Math.min(1, delta * 14);
    groupRef.current.position.x = THREE.MathUtils.lerp(groupRef.current.position.x, target.x, factor);
    groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, target.z, factor);
  });

  const rows = useMemo<NameplateRow[]>(
    () => [
      {
        kind: "text",
        text: d.isSkill ? `ā¦ -${d.damage}` : `-${d.damage}`,
        color: d.isSkill ? "#fcd34d" : "#fda4af",
        size: d.isSkill ? 20 : 16,
        weight: 900,
      },
    ],
    [d.isSkill, d.damage],
  );
  const style = d.isSkill ? SKILL_DAMAGE_STYLE : HIT_DAMAGE_STYLE;

  return (
        <group ref={groupRef} position={[d.x, 0, d.z]}>
          {/* 3D smÅ«gio Å¾iedas */}
          <mesh position={[0, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.25, 0.55, 16]} />
            <meshBasicMaterial
              color={d.isSkill ? "#fbbf24" : "#f43f5e"}
              transparent
              opacity={0.75}
              side={THREE.DoubleSide}
            />
          </mesh>

          <Nameplate
            rows={rows}
            style={style}
            position={[0, 3.05, 0]}
            distanceFactor={12}
          />
        </group>
  );
}

function CameraRig() {
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
  const selfId = useGameStore((s) => s.selfId);

  useFrame((_, delta) => {
    if (!controlsRef.current || !selfId) return;
    const self = useGameStore.getState().players[selfId];
    if (!self) return;
    const target = controlsRef.current.target;
    const lerpFactor = Math.min(1, delta * 8);
    target.x = THREE.MathUtils.lerp(target.x, self.x, lerpFactor);
    target.y = 1.0;
    target.z = THREE.MathUtils.lerp(target.z, self.z, lerpFactor);
    controlsRef.current.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      minDistance={6}
      maxDistance={28}
      maxPolarAngle={Math.PI / 2.25}
      minPolarAngle={Math.PI / 6}
      mouseButtons={{
        LEFT: undefined as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      }}
    />
  );
}

function FantasyTree({
  x,
  z,
  variant,
}: {
  x: number;
  z: number;
  variant: number;
}) {
  const crownRef = useRef<THREE.Group>(null);

  const foliage = [
    ["#285b32", "#397744", "#568d4c"],
    ["#315c35", "#477b43", "#719d53"],
    ["#24543a", "#34734c", "#60965b"],
    ["#375e30", "#527c3b", "#7d9849"],
  ];

  const [leafDark, leafMain, leafLight] = foliage[variant % foliage.length];

  const scale = [1, 0.9, 1.12, 0.96, 1.08, 0.88, 1.15, 0.98][variant % 8];

  useFrame(({ clock }) => {
    if (!crownRef.current) return;

    const t = clock.elapsedTime + variant * 1.7;

    // Lengvas medÅ¾io siÅ«bavimas
    crownRef.current.rotation.z = Math.sin(t * 0.65) * 0.018;
    crownRef.current.rotation.x = Math.cos(t * 0.5) * 0.012;
  });

  return (
    <group
      position={[x, 0, z]}
      rotation={[0, (variant % 4) * 0.7, 0]}
      scale={scale}
    >
      {/* =========================
          Å AKNYS
      ========================= */}

      {[0, 1, 2, 3].map((i) => {
        const angle = (i / 4) * Math.PI * 2;

        return (
          <mesh
            key={i}
            position={[Math.cos(angle) * 0.22, 0.3, Math.sin(angle) * 0.22]}
            rotation={[0, 0, Math.cos(angle) * 0.65]}
            castShadow
          >
            <cylinderGeometry args={[0.055, 0.19, 0.85, 7]} />
            <meshStandardMaterial color="#60402d" roughness={0.95} />
          </mesh>
        );
      })}

      {/* =========================
          KAMIENAS
      ========================= */}

      <mesh position={[0, 1.35, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.19, 0.36, 2.7, 12, 4]} />
        <meshStandardMaterial color="#65452e" roughness={0.95} />
      </mesh>

      {/* Kamieno Åviesi pusÄ— */}
      <mesh position={[-0.105, 1.4, 0.13]} rotation={[0, 0, -0.04]}>
        <cylinderGeometry args={[0.025, 0.055, 2.25, 6]} />
        <meshStandardMaterial color="#8b6441" roughness={1} />
      </mesh>

      {/* Kamieno Å¾ievÄ—s linijos */}
      {[0.7, 1.15, 1.8, 2.2].map((height, i) => (
        <mesh
          key={i}
          position={[0.04, height, 0.185]}
          rotation={[0, 0, (i % 2 ? 1 : -1) * 0.08]}
        >
          <boxGeometry args={[0.055, 0.3, 0.018]} />
          <meshStandardMaterial color="#493526" roughness={1} />
        </mesh>
      ))}

      {/* =========================
          Å AKOS IR LAJOS ANIMACIJA
      ========================= */}

      <group ref={crownRef} position={[0, 2.1, 0]}>
        {/* PagrindinÄ—s Åakos */}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh
              position={[side * 0.42, 0.35, 0]}
              rotation={[0, 0, -side * 0.85]}
              castShadow
            >
              <cylinderGeometry args={[0.07, 0.13, 1.05, 8]} />
              <meshStandardMaterial color="#60402d" roughness={0.95} />
            </mesh>

            <mesh
              position={[side * 0.22, 0.82, -0.02]}
              rotation={[0, 0, -side * 0.55]}
              castShadow
            >
              <cylinderGeometry args={[0.045, 0.075, 0.7, 7]} />
              <meshStandardMaterial color="#65452e" roughness={0.95} />
            </mesh>
          </group>
        ))}

        {/* GalinÄ—s Åakos */}
        <mesh position={[0, 0.65, -0.35]} rotation={[0.8, 0, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.12, 0.9, 8]} />
          <meshStandardMaterial color="#60402d" />
        </mesh>

        {/* =========================
            Å½ALUMYNÅ² PAGRINDAS
        ========================= */}

        {/* PagrindinÄ— laja */}
        <mesh position={[0, 1.55, 0]} scale={[1.35, 1.05, 1.2]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={leafMain} roughness={0.95} flatShading />
        </mesh>

        {/* Kairysis Å¾alumynÅ³ sluoksnis */}
        <mesh
          position={[-0.8, 1.25, 0.08]}
          scale={[0.95, 0.82, 0.95]}
          castShadow
        >
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={leafDark} roughness={1} flatShading />
        </mesh>

        {/* DeÅinysis Å¾alumynÅ³ sluoksnis */}
        <mesh position={[0.8, 1.35, 0.05]} scale={[0.92, 0.85, 0.9]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={leafMain} roughness={0.95} flatShading />
        </mesh>

        {/* GalinÄ— lajos dalis */}
        <mesh position={[0, 1.45, -0.73]} scale={[1, 0.9, 0.85]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={leafDark} roughness={1} flatShading />
        </mesh>

        {/* VirÅutinÄ— lajos dalis */}
        <mesh position={[0, 2.45, 0]} scale={[0.92, 0.95, 0.92]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={leafMain} roughness={0.95} flatShading />
        </mesh>

        {/* MaÅ¾esni Å¾alumynÅ³ debesÄ—liai */}
        {[
          [-0.5, 0.75, 0.55],
          [0.5, 0.85, 0.55],
          [-0.35, 1.95, 0.52],
          [0.4, 2.05, 0.48],
          [0.0, 2.8, 0.1],
          [-0.9, 1.65, -0.15],
          [0.9, 1.75, -0.12],
        ].map((pos, i) => (
          <mesh
            key={i}
            position={pos as [number, number, number]}
            scale={i === 4 ? 0.48 : 0.4}
            castShadow
          >
            <icosahedronGeometry args={[1, 1]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? leafLight : leafMain}
              roughness={0.95}
              flatShading
            />
          </mesh>
        ))}

        {/* Å viesos akcentai ant lapijos */}
        {[
          [-0.6, 2.0, 0.75],
          [0.5, 2.3, 0.65],
          [0, 2.85, 0.35],
          [-0.95, 1.4, 0.4],
          [0.95, 1.5, 0.35],
        ].map((pos, i) => (
          <mesh key={i} position={pos as [number, number, number]} scale={0.13}>
            <icosahedronGeometry args={[1, 1]} />
            <meshStandardMaterial color={leafLight} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function EuropeanWorld({
  onMoveClick,
}: {
  onMoveClick: (x: number, z: number) => void;
}) {
  const handleGroundClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onMoveClick(e.point.x, e.point.z);
  };

  const pillars = [
    [-12, -12],
    [12, -12],
    [-12, 12],
    [12, 12],
    [-12, 0],
    [12, 0],
  ];

  const trees = [
    [-22, -18],
    [-28, 10],
    [24, -20],
    [26, 16],
    [-18, 25],
    [18, 28],
    [-32, -28],
    [32, -30],
  ];

  return (
    <group>
      {/* Outer Hunting Meadow */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={handleGroundClick}
      >
        <planeGeometry args={[140, 140]} />
        <meshStandardMaterial color="#ad8748" roughness={0.95} />
      </mesh>

      {/* Constantinople-style Stone Plaza (Safe Zone) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
        receiveShadow
        onClick={handleGroundClick}
      >
        <circleGeometry args={[16, 48]} />
        <meshStandardMaterial color="#bba77c" roughness={0.85} />
      </mesh>

      {/* Inner Fountain / Monument */}
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.8, 2.2, 1.2, 16]} />
        <meshStandardMaterial color="#b7afa3" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.8, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.55, 1.8, 12]} />
        <meshStandardMaterial color="#cfc7bc" roughness={0.6} />
      </mesh>

      {/* Medieval Stone Pillars */}
      {pillars.map(([x, z], idx) => (
        <mesh key={idx} position={[x, 2.2, z]} castShadow receiveShadow>
          <boxGeometry args={[1.4, 4.4, 1.4]} />
          <meshStandardMaterial color="#8d8478" roughness={0.85} />
        </mesh>
      ))}

      {/* Stylized European Trees */}
      {trees.map(([x, z], idx) => (
        <FantasyTree key={idx} x={x} z={z} variant={idx} />
      ))}
    </group>
  );
}

const GameWorld3D = memo(function GameWorld3D({
  onMoveClick,
  onShopInteract,
}: {
  onMoveClick: (x: number, z: number) => void;
  onShopInteract: (shop: NpcShopData) => void;
}) {
  // Prenumeruojame tik ID sÄ…raÅus ā€“ kintanÄ¨ius duomenis kiekvienas modelis
  // pats skaito iÅ ā€˛storeā€ animacijos kadre, todÄ—l pasaulis nepersipieÅia 20 kartÅ³/s.
  const playerIds = useGameStore((s) => Object.keys(s.players).join(","));
  const monsterIds = useGameStore((s) => Object.keys(s.monsters).join(","));
  const selectedMonsterId = useGameStore((s) => s.selectedMonsterId);
  const selectMonster = useGameStore((s) => s.selectMonster);
  const selfId = useGameStore((s) => s.selfId);
  const ids = playerIds ? playerIds.split(",") : [];
  const mIds = monsterIds ? monsterIds.split(",") : [];

  return (
    <Canvas
      dpr={1}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      camera={{ position: [0, 14, 16], fov: 50 }}
      className="h-full w-full"
    >
      <color attach="background" args={["#d2a96c"]} />
      <fog attach="fog" args={["#d2a96c", 32, 88]} />
      <ambientLight intensity={0.75} />

      <hemisphereLight args={["#ffe3b0", "#59442c", 1.15]} />

      <directionalLight
        position={[12, 20, 10]}
        intensity={2}
      />

      <directionalLight
        position={[-10, 8, -8]}
        intensity={0.65}
        color="#9dbbff"
      />

      <EuropeanWorld onMoveClick={onMoveClick} />
      <NpcShopMesh shop={CENTRAL_MARKET} onInteract={onShopInteract} />
      <MoveIndicator />
      <DamageNumbers />

      {ids.map((id) => (
        <PlayerMesh key={id} playerId={id} isSelf={id === selfId} />
      ))}

      {mIds.map((id) => (
        <MonsterMesh
          key={id}
          monsterId={id}
          isSelected={id === selectedMonsterId}
          onSelect={selectMonster}
        />
      ))}

      <CameraRig />
    </Canvas>
  );
});

export default GameWorld3D;

