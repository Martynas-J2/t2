"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Nameplate, type NameplateRow } from "@/components/nameplate";
import * as THREE from "three";

export type NpcShopItem = {
  id: string;
  name: string;
  price: number;
  currency?: string;
  kind?: "potion" | "coin" | "blade" | "scroll";
  description?: string;
  stock?: number;
};

export type NpcShopData = {
  id: string;
  name: string;
  title?: string;
  x: number;
  z: number;
  rotationY?: number;
  items?: NpcShopItem[];
};

const SHOP_PLATE_STYLE = {
  bg: "rgba(2,6,23,0.85)",
  border: "rgba(252,211,77,0.3)",
  radius: 6,
  padX: 10,
  padY: 4,
  gap: 1,
};

function createLatheProfile(points: [number, number][], segments = 22) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

export function NpcShopMesh({
  shop,
  isSelected,
  onInteract,
}: {
  shop: NpcShopData;
  isSelected?: boolean;
  onInteract?: (shop: NpcShopData) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const npcBodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const potionRef = useRef<THREE.Mesh>(null);

  const geometries = useMemo(() => {
    const torso = createLatheProfile(
      [
        [0.0, 0.0],
        [0.145, 0.03],
        [0.135, 0.16],
        [0.17, 0.34],
        [0.195, 0.48],
        [0.17, 0.56],
        [0.072, 0.6],
        [0.0, 0.6],
      ],
      24,
    );
    torso.scale(1.14, 1, 0.78);

    const head = createLatheProfile(
      [
        [0.0, -0.11],
        [0.045, -0.095],
        [0.082, -0.06],
        [0.098, -0.005],
        [0.104, 0.048],
        [0.095, 0.095],
        [0.062, 0.125],
        [0.0, 0.135],
      ],
      24,
    );
    head.scale(0.94, 1, 1.05);

    const leg = createLatheProfile(
      [
        [0.0, 0.0],
        [0.075, -0.04],
        [0.068, -0.35],
        [0.052, -0.68],
        [0.0, -0.72],
      ],
      18,
    );

    const arm = createLatheProfile(
      [
        [0.0, 0.0],
        [0.056, -0.03],
        [0.052, -0.24],
        [0.04, -0.46],
        [0.0, -0.49],
      ],
      16,
    );

    const potionBottle = createLatheProfile(
      [
        [0.0, 0.0],
        [0.055, 0.01],
        [0.062, 0.07],
        [0.042, 0.12],
        [0.022, 0.15],
        [0.024, 0.18],
        [0.0, 0.18],
      ],
      18,
    );

    return { torso, head, leg, arm, potionBottle };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    const npcBody = npcBodyRef.current;
    if (!group || !npcBody) return;

    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const lerp = Math.min(1, dt * 10);

    group.position.x = THREE.MathUtils.lerp(group.position.x, shop.x, lerp);
    group.position.z = THREE.MathUtils.lerp(group.position.z, shop.z, lerp);

    if (shop.rotationY !== undefined) {
      const rotDiff = Math.atan2(
        Math.sin(shop.rotationY - group.rotation.y),
        Math.cos(shop.rotationY - group.rotation.y),
      );
      group.rotation.y += rotDiff * lerp;
    }

    // Kvėpavimas ir lengvas pasisveikinimo mostas
    npcBody.position.y = 0.72 + Math.sin(time * 2.0) * 0.012;
    npcBody.rotation.y = Math.sin(time * 0.7) * 0.04;

    if (headRef.current) {
      headRef.current.rotation.y = Math.sin(time * 1.1) * 0.14;
      headRef.current.rotation.x = Math.sin(time * 1.7) * 0.025;
    }

    if (rightArmRef.current) {
      // Kviečiantis gestas į pirkėją
      const wave = Math.sin(time * 2.6) * 0.14;
      rightArmRef.current.rotation.x = -0.55 + wave * 0.5;
      rightArmRef.current.rotation.z = -0.22 + wave * 0.35;
    }

    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = -0.35 + Math.cos(time * 1.8) * 0.04;
      leftArmRef.current.rotation.z = 0.12;
    }

    if (potionRef.current) {
      potionRef.current.rotation.y = time * 1.2;
    }
  });

  const itemCount = shop.items?.length ?? 0;
  const nameplateRows = useMemo<NameplateRow[]>(() => {
    const rows: NameplateRow[] = [
      {
        kind: "text",
        text: (shop.title ?? "NPC SHOP").toUpperCase(),
        color: "#fcd34d",
        size: 9,
        weight: 700,
        tracking: 1.8,
      },
      { kind: "text", text: shop.name, color: "#ffffff", size: 12, weight: 600 },
    ];
    if (itemCount > 0) {
      rows.push({
        kind: "text",
        text: `${itemCount} prekės · Spausk`,
        color: "#6ee7b7",
        size: 10,
      });
    }
    return rows;
  }, [shop.title, shop.name, itemCount]);

  const skin = "#dfb088";
  const skinShade = "#be8764";
  const tunic = "#6b4423";
  const apron = "#2c5e3b";
  const wood = "#5c3a21";
  const woodDark = "#3d2514";
  const gold = "#e5b84b";

  return (
    <group
      ref={groupRef}
      position={[shop.x, 0, shop.z]}
      rotation={[0, shop.rotationY ?? 0, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onInteract?.(shop);
      }}
    >
      {/* Sąveikos / pasirinkimo ratas ant žemės */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[0.92, 1.02, 48]} />
        <meshBasicMaterial
          color={isSelected ? "#f6d365" : "#74c69d"}
          transparent
          opacity={isSelected ? 0.95 : 0.55}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* =========================
          PREKYSTALIS (PRIEKIS +Z)
      ========================= */}
      <group position={[0, 0, 0.52]}>
        {/* Kairė ir dešinė spintelės */}
        {[-0.62, 0.62].map((xPos, idx) => (
          <group key={idx} position={[xPos, 0.42, 0]}>
            <mesh>
              <boxGeometry args={[0.36, 0.84, 0.52]} />
              <meshStandardMaterial color={wood} roughness={0.82} />
            </mesh>
            {/* Dekoratyvinė durelių rėmelio juosta */}
            <mesh position={[0, 0, 0.265]}>
              <boxGeometry args={[0.24, 0.56, 0.02]} />
              <meshStandardMaterial color={woodDark} roughness={0.88} />
            </mesh>
          </group>
        ))}

        {/* Apatinė lentyna tarp spintelių */}
        <mesh position={[0, 0.14, -0.04]}>
          <boxGeometry args={[0.92, 0.05, 0.42]} />
          <meshStandardMaterial color={woodDark} roughness={0.86} />
        </mesh>

        {/* Viršutinis prekystalio stalviršis */}
        <mesh position={[0, 0.86, 0.02]}>
          <boxGeometry args={[1.76, 0.07, 0.66]} />
          <meshStandardMaterial color={woodDark} roughness={0.74} />
        </mesh>

        {/* Paauksuotas prekystalio apvadas */}
        <mesh position={[0, 0.86, 0.355]}>
          <boxGeometry args={[1.78, 0.03, 0.02]} />
          <meshStandardMaterial color={gold} metalness={0.75} roughness={0.28} />
        </mesh>

        {/* =========================
            PREKĖS ANT PREKYSTALIO
        ========================= */}
        {/* 1. Švytintis eliksyro buteliukas */}
        <group position={[-0.42, 0.895, 0.06]}>
          <mesh geometry={geometries.potionBottle}>
            <meshPhysicalMaterial
              color="#5ce1e6"
              emissive="#00b4d8"
              emissiveIntensity={1.4}
              roughness={0.15}
              transmission={0.25}
            />
          </mesh>
          {/* Kamštis */}
          <mesh position={[0, 0.19, 0]}>
            <cylinderGeometry args={[0.02, 0.017, 0.035, 12]} />
            <meshStandardMaterial color="#8d5b34" roughness={0.9} />
          </mesh>
        </group>

        {/* 2. Auksinių monetų krūvelė */}
        <group position={[0.0, 0.895, 0.08]}>
          {[
            [0, 0.012, 0],
            [0.04, 0.012, 0.02],
            [-0.035, 0.012, -0.02],
            [0.01, 0.032, 0.01],
          ].map(([mx, my, mz], idx) => (
            <mesh key={idx} position={[mx, my, mz]}>
              <cylinderGeometry args={[0.042, 0.042, 0.022, 16]} />
              <meshStandardMaterial color={gold} metalness={0.85} roughness={0.22} />
            </mesh>
          ))}
        </group>

        {/* 3. Mažas prekybininko durklas / peilis ant stovo */}
        <group position={[0.42, 0.91, 0.04]} rotation={[0, 0.4, Math.PI / 2 - 0.12]}>
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[0.028, 0.24, 0.008]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0, -0.01, 0]}>
            <boxGeometry args={[0.1, 0.02, 0.025]} />
            <meshStandardMaterial color={gold} metalness={0.8} roughness={0.28} />
          </mesh>
          <mesh position={[0, -0.08, 0]}>
            <cylinderGeometry args={[0.016, 0.018, 0.1, 12]} />
            <meshStandardMaterial color="#3b2314" roughness={0.8} />
          </mesh>
        </group>
      </group>

      {/* =========================
          PARDAVĖJAS ŽMOGELIUKAS (UŽ PREKYSTALIO)
      ========================= */}
      <group ref={npcBodyRef} position={[0, 0.72, -0.02]}>
        {/* Kelnės / kojos */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.105, -0.02, 0]}>
            <mesh geometry={geometries.leg}>
              <meshStandardMaterial color="#2b2d42" roughness={0.85} />
            </mesh>
            {/* Batas */}
            <mesh position={[0, -0.71, 0.035]} scale={[0.058, 0.042, 0.12]}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshStandardMaterial color="#231610" roughness={0.7} />
            </mesh>
          </group>
        ))}

        {/* Liemuo / marškiniai */}
        <mesh geometry={geometries.torso}>
          <meshStandardMaterial color={tunic} roughness={0.78} />
        </mesh>

        {/* Pardavėjo prijuostė */}
        <mesh position={[0, 0.16, 0.115]} rotation={[-0.08, 0, 0]}>
          <boxGeometry args={[0.29, 0.38, 0.02]} />
          <meshStandardMaterial color={apron} roughness={0.86} />
        </mesh>

        {/* Diržas */}
        <mesh position={[0, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.15, 0.85, 1]}>
          <torusGeometry args={[0.142, 0.022, 10, 28]} />
          <meshStandardMaterial color="#3a2214" roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.07, 0.135]}>
          <boxGeometry args={[0.055, 0.045, 0.02]} />
          <meshStandardMaterial color={gold} metalness={0.85} roughness={0.22} />
        </mesh>

        {/* Kairė ranka */}
        <group ref={leftArmRef} position={[-0.225, 0.5, 0]}>
          <mesh geometry={geometries.arm}>
            <meshStandardMaterial color={tunic} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.5, 0.02]}>
            <sphereGeometry args={[0.044, 14, 12]} />
            <meshStandardMaterial color={skin} roughness={0.72} />
          </mesh>
        </group>

        {/* Dešinė ranka (kviečianti / rodanti į prekes) */}
        <group ref={rightArmRef} position={[0.225, 0.5, 0]}>
          <mesh geometry={geometries.arm}>
            <meshStandardMaterial color={tunic} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.5, 0.02]}>
            <sphereGeometry args={[0.044, 14, 12]} />
            <meshStandardMaterial color={skin} roughness={0.72} />
          </mesh>
          {/* Mažas eliksyras rankoje */}
          <mesh ref={potionRef} position={[0, -0.54, 0.08]} scale={0.75}>
            <cylinderGeometry args={[0.032, 0.045, 0.1, 14]} />
            <meshStandardMaterial
              color="#72efdd"
              emissive="#06d6a0"
              emissiveIntensity={1.1}
              roughness={0.2}
            />
          </mesh>
        </group>

        {/* Kaklas */}
        <mesh position={[0, 0.62, 0.01]}>
          <cylinderGeometry args={[0.052, 0.064, 0.11, 16]} />
          <meshStandardMaterial color={skinShade} roughness={0.74} />
        </mesh>

        {/* Galva */}
        <group ref={headRef} position={[0, 0.75, 0.015]}>
          <mesh geometry={geometries.head}>
            <meshStandardMaterial color={skin} roughness={0.7} />
          </mesh>

          {/* Nosis */}
          <mesh position={[0, -0.005, 0.102]} rotation={[-0.2, 0, 0]}>
            <coneGeometry args={[0.016, 0.048, 12]} />
            <meshStandardMaterial color={skinShade} roughness={0.72} />
          </mesh>

          {/* Akys */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.035, 0.018, 0.09]}>
              <sphereGeometry args={[0.012, 12, 12]} />
              <meshStandardMaterial color="#221c18" roughness={0.3} />
            </mesh>
          ))}

          {/* Antakiai */}
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * 0.036, 0.038, 0.094]}
              rotation={[0, 0, side * 0.1]}
            >
              <boxGeometry args={[0.034, 0.008, 0.01]} />
              <meshStandardMaterial color="#4a3222" roughness={0.85} />
            </mesh>
          ))}

          {/* Prekybininko skrybėlė */}
          <group position={[0, 0.105, -0.005]} rotation={[-0.06, 0, 0]}>
            <mesh>
              <cylinderGeometry args={[0.19, 0.2, 0.025, 24]} />
              <meshStandardMaterial color={woodDark} roughness={0.82} />
            </mesh>
            <mesh position={[0, 0.065, 0]}>
              <cylinderGeometry args={[0.105, 0.115, 0.11, 20]} />
              <meshStandardMaterial color={tunic} roughness={0.78} />
            </mesh>
            <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.113, 0.01, 8, 24]} />
              <meshStandardMaterial color={gold} metalness={0.85} roughness={0.22} />
            </mesh>
          </group>
        </group>
      </group>

      {/* =========================
          VARDAS IR LENTELĖ
      ========================= */}
      <Nameplate
        rows={nameplateRows}
        style={SHOP_PLATE_STYLE}
        position={[0, 2.05, 0.2]}
        distanceFactor={14}
      />
    </group>
  );
}
