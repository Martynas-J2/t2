import { create } from "zustand";

export type CharClass = "Warrior" | "Rogue" | "Wizard" | "Cleric" | "Bard";

export type MonsterType = "Goblin" | "Wolf" | "Skeleton" | "Orc" | "Golem";

export type MonsterData = {
  id: string;
  name: string;
  type: MonsterType;
  level: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  isDead?: boolean;
  /** Skaitiklis – kai pasikeičia, paleidžiama atakos animacija */
  attackTrigger?: number | string;
};

export type NetworkPlayer = {
  id: string;
  name: string;
  charClass: CharClass;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  level: number;
  xp?: number;
  maxXp?: number;
  potions?: number;
  gold?: number;
  inventory?: Record<string, number>;
  attackTrigger?: number;
};

export type ChatMessage = {
  id: string;
  sender: string;
  text: string;
  type: "all" | "system";
};

export type DamageNumber = {
  id: string;
  monsterId?: string;
  playerId?: string;
  x: number;
  z: number;
  damage: number;
  isSkill?: boolean;
  createdAt: number;
};

/** Paviršutiniškas palyginimas – jei niekas nepasikeitė, naudojame seną objektą. */
function shallowEqual<T extends object>(a: T, b: T) {
  const ak = Object.keys(a) as (keyof T)[];
  if (ak.length !== Object.keys(b).length) return false;
  return ak.every((k) => a[k] === b[k]);
}

/** Palieka tuos pačius objektus, kai serverio duomenys nepasikeitė (mažiau perpiešimų). */
function mergeById<T extends { id: string }>(
  prev: Record<string, T>,
  list: T[],
): Record<string, T> | null {
  const next: Record<string, T> = {};
  let changed = Object.keys(prev).length !== list.length;
  for (const item of list) {
    const old = prev[item.id];
    if (old && shallowEqual(old, item)) {
      next[item.id] = old;
    } else {
      next[item.id] = item;
      changed = true;
    }
  }
  return changed ? next : null;
}

const MAX_CHAT_MESSAGES = 50;
const MAX_DAMAGE_NUMBERS = 15;
const DAMAGE_NUMBER_LIFETIME_MS = 1000;

type GameStore = {
  connected: boolean;
  joined: boolean;
  selfId: string | null;
  players: Record<string, NetworkPlayer>;
  monsters: Record<string, MonsterData>;
  selectedMonsterId: string | null;
  combatLog: string | null;
  damageNumbers: DamageNumber[];
  chatMessages: ChatMessage[];
  moveIndicator: { x: number; z: number; time: number } | null;

  setConnected: (connected: boolean) => void;
  setSelf: (player: NetworkPlayer) => void;
  setWorldPlayers: (players: NetworkPlayer[]) => void;
  setWorldMonsters: (monsters: MonsterData[]) => void;
  selectMonster: (id: string | null) => void;
  setCombatLog: (log: string | null) => void;
  addDamageNumber: (d: Omit<DamageNumber, "createdAt">) => void;
  addChatMessage: (msg: ChatMessage) => void;
  setMoveIndicator: (x: number, z: number) => void;
  resetSession: () => void;
};

const initialSession = {
  connected: false,
  joined: false,
  selfId: null,
  players: {} as Record<string, NetworkPlayer>,
  monsters: {} as Record<string, MonsterData>,
  selectedMonsterId: null,
  combatLog: null,
  damageNumbers: [] as DamageNumber[],
  chatMessages: [] as ChatMessage[],
  moveIndicator: null,
};

export const useGameStore = create<GameStore>((set) => ({
  ...initialSession,

  setConnected: (connected) => set({ connected }),

  setSelf: (player) =>
    set((state) => ({
      joined: true,
      selfId: player.id,
      players: { ...state.players, [player.id]: player },
    })),

  setWorldPlayers: (list) =>
    set((state) => {
      const next = mergeById(state.players, list);
      return next ? { players: next } : state;
    }),

  setWorldMonsters: (list) =>
    set((state) => {
      const next = mergeById(state.monsters, list);
      if (!next) return state;

      // Nugalėto monstro žymėjimas nebereikalingas
      const selected = state.selectedMonsterId;
      const selectionStillValid =
        selected !== null && next[selected] && !next[selected].isDead;

      return {
        monsters: next,
        selectedMonsterId: selectionStillValid ? selected : null,
      };
    }),

  selectMonster: (id) => set({ selectedMonsterId: id }),

  setCombatLog: (log) => set({ combatLog: log }),

  addDamageNumber: (d) =>
    set((state) => {
      const now = Date.now();
      const active = state.damageNumbers.filter(
        (n) => now - n.createdAt < DAMAGE_NUMBER_LIFETIME_MS,
      );
      return {
        damageNumbers: [
          ...active.slice(-(MAX_DAMAGE_NUMBERS - 1)),
          { ...d, createdAt: now },
        ],
      };
    }),

  addChatMessage: (msg) =>
    set((state) => ({
      chatMessages: [...state.chatMessages.slice(-(MAX_CHAT_MESSAGES - 1)), msg],
    })),

  setMoveIndicator: (x, z) => set({ moveIndicator: { x, z, time: Date.now() } }),

  resetSession: () => set({ ...initialSession }),
}));
