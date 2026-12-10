"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";

export type NameplateRow =
  | {
      kind: "text";
      text: string;
      color: string;
      size: number;
      weight?: number;
      /** Tarpai tarp raidžių (px) */
      tracking?: number;
    }
  | {
      kind: "bar";
      /** 0–100 */
      pct: number;
      color: string;
      trackColor: string;
      width: number;
      height: number;
    };

type NameplateStyle = {
  bg: string;
  border?: string;
  /** Kampų apvalinimas (px); didelė reikšmė = „pilulė“ */
  radius: number;
  padX: number;
  padY: number;
  gap: number;
};

const FONT_FAMILY = 'ui-sans-serif, system-ui, "Segoe UI", Arial, sans-serif';
const RESOLUTION = 2; // tekstūros ryškumas (px vienam CSS px)
/** ~ drei <Html distanceFactor> ekvivalentas: pasaulio vienetai vienam px = factor / 900 */
const REFERENCE_VIEWPORT_HEIGHT = 900;

function setFont(ctx: CanvasRenderingContext2D, row: NameplateRow & { kind: "text" }) {
  ctx.font = `${row.weight ?? 400} ${row.size}px ${FONT_FAMILY}`;
  if ("letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
      `${row.tracking ?? 0}px`;
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function measure(rows: NameplateRow[], style: NameplateStyle) {
  const scratch = document.createElement("canvas").getContext("2d")!;
  let contentW = 0;
  let contentH = 0;
  const heights: number[] = [];

  for (const row of rows) {
    let w: number;
    let h: number;
    if (row.kind === "text") {
      setFont(scratch, row);
      w = scratch.measureText(row.text).width;
      h = Math.ceil(row.size * 1.25);
    } else {
      w = row.width;
      h = row.height;
    }
    contentW = Math.max(contentW, w);
    contentH += h;
    heights.push(h);
  }
  contentH += style.gap * Math.max(0, rows.length - 1);

  return {
    heights,
    width: Math.ceil(contentW + style.padX * 2),
    height: Math.ceil(contentH + style.padY * 2),
  };
}

/**
 * Užrašas virš objekto, nupieštas į tekstūrą ir rodomas kaip 3D sprite.
 * Skirtingai nei <Html>, nekuria DOM elementų ir neperskaičiuojamas kiekvieną kadrą.
 * Tekstūra perpiešiama tik kai pasikeičia `rows` / `style` (naudok useMemo!).
 */
export function Nameplate({
  rows,
  style,
  position,
  distanceFactor = 14,
  scaleCompensation = 1,
}: {
  rows: NameplateRow[];
  style: NameplateStyle;
  position: [number, number, number];
  distanceFactor?: number;
  /** Jei tėvinė grupė mastelio keičiama – perduok 1/mastelis, kad dydis nesikeistų */
  scaleCompensation?: number;
}) {
  const layout = useMemo(() => measure(rows, style), [rows, style]);

  // Tekstūra perkuriama tik kai pasikeičia turinys (pvz. HP) – tai pigu ir vyksta retai.
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = layout.width * RESOLUTION;
    canvas.height = layout.height * RESOLUTION;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);

    roundRect(ctx, 0.5, 0.5, layout.width - 1, layout.height - 1, style.radius);
    ctx.fillStyle = style.bg;
    ctx.fill();
    if (style.border) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = style.border;
      ctx.stroke();
    }

    let y = style.padY;
    rows.forEach((row, i) => {
      const h = layout.heights[i];
      if (row.kind === "text") {
        setFont(ctx, row);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = row.color;
        // letterSpacing pridedamas ir po paskutinės raidės – kompensuojame
        const offset = (row.tracking ?? 0) / 2;
        ctx.fillText(row.text, layout.width / 2 + offset, y + h / 2 + 0.5);
      } else {
        const x = (layout.width - row.width) / 2;
        roundRect(ctx, x, y, row.width, row.height, row.height / 2);
        ctx.fillStyle = row.trackColor;
        ctx.fill();
        const fillW = (row.width * Math.max(0, Math.min(100, row.pct))) / 100;
        if (fillW > 0.5) {
          ctx.save();
          roundRect(ctx, x, y, row.width, row.height, row.height / 2);
          ctx.clip();
          ctx.fillStyle = row.color;
          ctx.fillRect(x, y, fillW, row.height);
          ctx.restore();
        }
      }
      y += h + style.gap;
    });

    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [layout, rows, style]);

  useEffect(() => () => texture.dispose(), [texture]);

  const worldPerPx = (distanceFactor / REFERENCE_VIEWPORT_HEIGHT) * scaleCompensation;

  return (
    <sprite
      position={position}
      scale={[layout.width * worldPerPx, layout.height * worldPerPx, 1]}
      renderOrder={999}
      raycast={() => null}
    >
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
        fog={false}
      />
    </sprite>
  );
}
