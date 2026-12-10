"use client";

import { useEffect, useState } from "react";
import type { NpcShopData, NpcShopItem } from "./NpcShopMesh";

export type ShopItemWithDetails = NpcShopItem & {
  description?: string;
  stock?: number; // undefined arba -1 = neribotas
};

export type ShopBuyResult = { success: boolean; message?: string };

type NpcShopModalProps = {
  shop: (Omit<NpcShopData, "items"> & { items?: ShopItemWithDetails[] }) | null;
  playerGold: number;
  onClose: () => void;
  onBuy: (
    item: ShopItemWithDetails,
    quantity: number,
  ) => ShopBuyResult | Promise<ShopBuyResult>;
};

const ITEM_BADGES: Record<
  NonNullable<NpcShopItem["kind"]>,
  { label: string; icon: string; badgeClass: string }
> = {
  potion: {
    label: "Eliksyras",
    icon: "🧪",
    badgeClass: "border-cyan-400/30 bg-cyan-950/60 text-cyan-300",
  },
  blade: {
    label: "Ginklas",
    icon: "🗡️",
    badgeClass: "border-rose-400/30 bg-rose-950/60 text-rose-300",
  },
  coin: {
    label: "Vertybė",
    icon: "🪙",
    badgeClass: "border-amber-400/30 bg-amber-950/60 text-amber-300",
  },
  scroll: {
    label: "Ritinys",
    icon: "📜",
    badgeClass: "border-violet-400/30 bg-violet-950/60 text-violet-300",
  },
};

export function NpcShopModal({
  shop,
  playerGold,
  onClose,
  onBuy,
}: NpcShopModalProps) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);

  useEffect(() => {
    if (!shop) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shop, onClose]);

  if (!shop) return null;

  const items = shop.items ?? [];

  const getQty = (itemId: string) => quantities[itemId] ?? 1;

  const updateQty = (item: ShopItemWithDetails, delta: number) => {
    const current = getQty(item.id);
    const maxStock =
      item.stock !== undefined && item.stock >= 0 ? item.stock : 99;
    const next = Math.max(1, Math.min(maxStock, current + delta));
    setQuantities((prev) => ({ ...prev, [item.id]: next }));
  };

  const handlePurchase = async (item: ShopItemWithDetails) => {
    const qty = getQty(item.id);
    const totalCost = item.price * qty;

    if (item.stock !== undefined && item.stock >= 0 && qty > item.stock) {
      setFeedback({ type: "error", text: "Nepakanka prekės likučio." });
      return;
    }

    if (playerGold < totalCost) {
      setFeedback({
        type: "error",
        text: `Trūksta aukso! Reikia ${totalCost} ${item.currency ?? "G"}.`,
      });
      return;
    }

    setPendingItemId(item.id);
    try {
      const result = await onBuy(item, qty);
      if (!result.success) {
        setFeedback({
          type: "error",
          text: result.message ?? "Nepavyko įvykdyti pirkimo.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: `Nupirkta: ${item.name} (×${qty}) už ${totalCost} ${item.currency ?? "G"}`,
      });
      setQuantities((prev) => ({ ...prev, [item.id]: 1 }));
    } catch {
      setFeedback({ type: "error", text: "Serveris nepatvirtino pirkimo." });
    } finally {
      setPendingItemId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-amber-300/25 bg-slate-950/95 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Antraštė */}
        <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/90 px-5 py-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
              {shop.title ?? "NPC SHOP"}
            </div>
            <h2 className="text-lg font-bold text-white">{shop.name}</h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-right">
              <div className="text-[10px] uppercase tracking-wider text-amber-200/80">
                Tavo auksas
              </div>
              <div className="text-sm font-bold text-amber-300">
                🪙 {playerGold} G
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Uždaryti parduotuvę"
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm text-slate-300 transition hover:bg-white/15 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Pranešimo juosta */}
        {feedback && (
          <div
            className={`border-b px-5 py-2 text-xs font-medium ${
              feedback.type === "success"
                ? "border-emerald-400/20 bg-emerald-500/15 text-emerald-300"
                : "border-rose-400/20 bg-rose-500/15 text-rose-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Prekių sąrašas */}
        <div className="max-h-96 space-y-2.5 overflow-y-auto p-5">
          {items.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-white/5 py-10 text-center text-sm text-slate-400">
              Šiuo metu prekių nėra.
            </div>
          ) : (
            items.map((item) => {
              const badge =
                ITEM_BADGES[item.kind ?? "potion"] ?? ITEM_BADGES.potion;
              const qty = getQty(item.id);
              const totalPrice = item.price * qty;
              const outOfStock = item.stock !== undefined && item.stock === 0;
              const canAfford = playerGold >= totalPrice && !outOfStock;

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-white/10 bg-slate-900/75 p-3.5 transition hover:border-amber-300/30 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-xl">
                      {badge.icon}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">
                          {item.name}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {item.description && (
                        <p className="mt-0.5 text-xs text-slate-400">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-1 flex items-center gap-3 text-xs">
                        <span className="font-semibold text-amber-300">
                          {item.price} {item.currency ?? "G"} / vnt.
                        </span>
                        {item.stock !== undefined && item.stock >= 0 && (
                          <span className="text-slate-400">
                            Liko: {item.stock}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Kiekis ir pirkimo mygtukas */}
                  <div className="flex items-center justify-end gap-2">
                    <div className="flex items-center rounded-md border border-white/10 bg-slate-950">
                      <button
                        type="button"
                        disabled={pendingItemId !== null || qty <= 1 || outOfStock}
                        onClick={() => updateQty(item, -1)}
                        className="px-2 py-1 text-xs font-bold text-slate-300 hover:text-white disabled:opacity-35"
                      >
                        −
                      </button>
                      <span className="min-w-[1.75rem] text-center text-xs font-semibold">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={
                          pendingItemId !== null ||
                          outOfStock ||
                          (item.stock !== undefined &&
                            item.stock >= 0 &&
                            qty >= item.stock)
                        }
                        onClick={() => updateQty(item, 1)}
                        className="px-2 py-1 text-xs font-bold text-slate-300 hover:text-white disabled:opacity-35"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!canAfford || pendingItemId !== null}
                      onClick={() => handlePurchase(item)}
                      className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                    >
                      {pendingItemId === item.id
                        ? "Perkama..."
                        : outOfStock
                          ? "Išpirkta"
                          : `Pirkti (${totalPrice} G)`}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Apačia */}
        <div className="flex items-center justify-between border-t border-white/10 bg-slate-900/60 px-5 py-2.5 text-[11px] text-slate-400">
          <span>Paspausk ESC norėdamas uždaryti</span>
          <button
            type="button"
            onClick={onClose}
            className="font-medium text-slate-300 hover:text-white"
          >
            Išeiti iš parduotuvės
          </button>
        </div>
      </div>
    </div>
  );
}
