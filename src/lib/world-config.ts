import type { NpcShopData } from "@/components/NpcShopMesh";

/**
 * Pasaulio konstantos, kurias naudoja klientas.
 * SVARBU: `SHOP_INTERACT_RANGE`, parduotuvės ID ir padėtis turi sutapti su
 * `server/index.mjs` (serveris yra tiesos šaltinis ir pirkimą tikrina pats).
 */
export const SHOP_INTERACT_RANGE = 4;

export const CENTRAL_MARKET: NpcShopData = {
  id: "central-market",
  name: "Konstantinopolio prekeivis",
  title: "Miesto turgus",
  x: 5,
  z: 8,
  rotationY: Math.PI,
  items: [
    {
      id: "health-potion",
      name: "Gydomasis eliksyras",
      price: 25,
      kind: "potion",
      description: "Prideda vieną eliksyrą (+60 HP, +40 MP).",
    },
  ],
};
