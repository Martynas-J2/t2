"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import GameWorld3D from "@/components/game-world-3d";
import {
  NpcShopModal,
  type ShopBuyResult,
  type ShopItemWithDetails,
} from "@/components/NpcShopModal";
import type { NpcShopData } from "@/components/NpcShopMesh";
import { useGameStore, type CharClass } from "@/lib/game-store";
import { SHOP_INTERACT_RANGE } from "@/lib/world-config";

const GAME_SERVER_URL =
  process.env.NEXT_PUBLIC_GAME_SERVER_URL || "http://localhost:3001";
const SHOP_BUY_TIMEOUT_MS = 4000;
const COMBAT_LOG_TTL_MS = 4000;

const CLASSES: { name: CharClass; desc: string }[] = [
  { name: "Warrior", desc: "Aukštas HP, dvirankis kalavijas / skydas" },
  { name: "Rogue", desc: "Greiti kritiniai smūgiai, durklai / arbaletas" },
  { name: "Wizard", desc: "Galinga AoE magija, lazda" },
  { name: "Cleric", desc: "Gydymas ir apsauginiai burtai" },
  { name: "Bard", desc: "Grupės dainos ir greičio buff'ai" },
];

function percent(value: number, max: number) {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export default function Home() {
  const socketRef = useRef<Socket | null>(null);
  const [nameInput, setNameInput] = useState("Riteris");
  const [selectedClass, setSelectedClass] = useState<CharClass>("Warrior");
  const [chatInput, setChatInput] = useState("");
  const [activeShop, setActiveShop] = useState<NpcShopData | null>(null);

  const connected = useGameStore((s) => s.connected);
  const joined = useGameStore((s) => s.joined);
  const selfId = useGameStore((s) => s.selfId);
  const onlineCount = useGameStore((s) => Object.keys(s.players).length);
  const self = useGameStore((s) => (s.selfId ? s.players[s.selfId] : null));
  const selectedMonster = useGameStore((s) =>
    s.selectedMonsterId ? s.monsters[s.selectedMonsterId] : null
  );
  const combatLog = useGameStore((s) => s.combatLog);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const setConnected = useGameStore((s) => s.setConnected);
  const setSelf = useGameStore((s) => s.setSelf);
  const setWorldPlayers = useGameStore((s) => s.setWorldPlayers);
  const setWorldMonsters = useGameStore((s) => s.setWorldMonsters);
  const setCombatLog = useGameStore((s) => s.setCombatLog);
  const addDamageNumber = useGameStore((s) => s.addDamageNumber);
  const addChatMessage = useGameStore((s) => s.addChatMessage);
  const setMoveIndicator = useGameStore((s) => s.setMoveIndicator);
  const resetSession = useGameStore((s) => s.resetSession);

  useEffect(() => {
    const socket = io(GAME_SERVER_URL, {
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    const handleLostConnection = () => {
      resetSession();
      setActiveShop(null);
    };

    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", handleLostConnection);
    socket.on("connect_error", handleLostConnection);
    socket.on("player:self", (player) => setSelf(player));
    socket.on("world:state", (state) => {
      if (Array.isArray(state?.players)) {
        setWorldPlayers(state.players);
      }
      if (Array.isArray(state?.monsters)) {
        setWorldMonsters(state.monsters);
      }
    });
    socket.on("chat:message", (msg) => addChatMessage(msg));
    socket.on("combat:log", (log) => setCombatLog(log));
    socket.on("combat:damage", (d) => addDamageNumber(d));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [setConnected, resetSession, setSelf, setWorldPlayers, setWorldMonsters, setCombatLog, addDamageNumber, addChatMessage]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socketRef.current || !connected) return;
    socketRef.current.emit("player:join", {
      name: nameInput,
      charClass: selectedClass,
    });
  };

  const handleMoveClick = useCallback(
    (x: number, z: number) => {
      if (!socketRef.current || !joined) return;
      setMoveIndicator(x, z);
      socketRef.current.emit("player:move", { x, z });
    },
    [joined, setMoveIndicator]
  );

  const handleAttack = useCallback(
    (skillSlot: 1 | 2 = 1) => {
      const targetId = useGameStore.getState().selectedMonsterId;
      if (!socketRef.current || !joined) return;
      if (!targetId) {
        setCombatLog("Pirmiausia paspausk ant monstro, kad jį pažymėtum!");
        return;
      }
      socketRef.current.emit("combat:attack", {
        monsterId: targetId,
        skillSlot,
      });
    },
    [joined, setCombatLog]
  );

  const handleUsePotion = useCallback(() => {
    if (!socketRef.current || !joined) return;
    socketRef.current.emit("player:usePotion");
  }, [joined]);

  const handleShopBuy = useCallback(
    (item: ShopItemWithDetails, quantity: number) =>
      new Promise<ShopBuyResult>((resolve) => {
        const socket = socketRef.current;
        if (!socket || !joined || !activeShop) {
          resolve({ success: false, message: "Nėra ryšio su serveriu." });
          return;
        }

        socket.timeout(SHOP_BUY_TIMEOUT_MS).emit(
          "shop:buy",
          { shopId: activeShop.id, itemId: item.id, quantity },
          (
            error: Error | null,
            response: ShopBuyResult | undefined,
          ) => {
            if (error || !response) {
              resolve({
                success: false,
                message: "Serveris nepatvirtino pirkimo.",
              });
              return;
            }
            resolve({
              success: response.success === true,
              message: response.message,
            });
          },
        );
      }),
    [joined, activeShop],
  );

  const handleCloseShop = useCallback(() => setActiveShop(null), []);

  const handleShopInteract = useCallback(
    (shop: NpcShopData) => {
      const player = selfId ? useGameStore.getState().players[selfId] : null;
      if (!player || Math.hypot(player.x - shop.x, player.z - shop.z) > SHOP_INTERACT_RANGE) {
        setCombatLog("Prieik arčiau prekybininko, kad galėtum apsipirkti.");
        return;
      }
      setActiveShop(shop);
    },
    [selfId, setCombatLog],
  );

  useEffect(() => {
    if (!joined || activeShop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "1" || e.key === " ") {
        e.preventDefault();
        handleAttack(1);
      } else if (e.key === "2") {
        handleAttack(2);
      } else if (e.key === "3") {
        handleUsePotion();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [joined, activeShop, handleAttack, handleUsePotion]);

  // Uždarome parduotuvę, jei žaidėjas nuėjo per toli (serveris vis tiek tikrina atstumą)
  useEffect(() => {
    if (!activeShop) return;
    return useGameStore.subscribe((state) => {
      const me = state.selfId ? state.players[state.selfId] : null;
      if (
        me &&
        Math.hypot(me.x - activeShop.x, me.z - activeShop.z) >
          SHOP_INTERACT_RANGE + 1
      ) {
        setActiveShop(null);
      }
    });
  }, [activeShop]);

  // Kovos žinutė dingsta savaime
  useEffect(() => {
    if (!combatLog) return;
    const timer = window.setTimeout(
      () => setCombatLog(null),
      COMBAT_LOG_TTL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [combatLog, setCombatLog]);

  // Pokalbis visada slenka į naujausią žinutę
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [chatMessages]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socketRef.current || !joined || !chatInput.trim()) return;
    socketRef.current.emit("chat:send", chatInput.trim());
    setChatInput("");
  };

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-stone-950 text-stone-100">
      {/* 3D World */}
      <GameWorld3D
        onMoveClick={handleMoveClick}
        onShopInteract={handleShopInteract}
      />
      {joined && (
        <NpcShopModal
          key={activeShop?.id ?? "closed"}
          shop={activeShop}
          playerGold={self?.gold ?? 0}
          onClose={handleCloseShop}
          onBuy={handleShopBuy}
        />
      )}

      {/* Login / Character Creation Overlay */}
      {!joined && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={handleJoin}
            className="w-full max-w-md rounded-xl border border-amber-500/30 bg-stone-900/95 p-6 shadow-2xl"
          >
            <h1 className="text-center text-2xl font-bold tracking-wide text-amber-300">
              Chronicles of Constantinople
            </h1>
            <p className="mt-1 text-center text-xs text-stone-400">
              Europietiškas 3D MMORPG •{" "}
              {connected ? (
                <span className="text-emerald-400">Serveris prisijungtas</span>
              ) : (
                <span className="text-rose-400">
                  Jungiamasi prie serverio (port 3001)...
                </span>
              )}
            </p>

            <div className="mt-5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                Veikėjo vardas
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={18}
                className="mt-1.5 w-full rounded-lg border border-stone-700 bg-stone-800 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                placeholder="Įvesk vardą..."
              />
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                Pasirink klasę
              </label>
              <div className="mt-2 grid grid-cols-1 gap-2">
                {CLASSES.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setSelectedClass(c.name)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                      selectedClass === c.name
                        ? "border-amber-400 bg-amber-500/15 text-amber-200"
                        : "border-stone-700 bg-stone-800/70 text-stone-300 hover:border-stone-500"
                    }`}
                  >
                    <span className="font-bold">{c.name}</span>
                    <span className="text-[11px] text-stone-400">{c.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={!connected}
              className="mt-6 w-full rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-stone-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Įžengti į pasaulį
            </button>
          </form>
        </div>
      )}

      {/* In-Game HUD */}
      {joined && self && (
        <>
          {/* Top-Left: Character Status */}
          <div className="pointer-events-none absolute left-4 top-4 z-10 w-64 rounded-lg border border-amber-500/30 bg-stone-900/80 p-3 backdrop-blur-sm">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300">{self.name}</span>
              <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[11px] text-stone-300">
                Lv.{self.level} {self.charClass}
              </span>
            </div>
            <div className="mt-1 text-right text-xs font-semibold text-amber-300">
              Auksas: {self.gold ?? 0} G
            </div>
            <div className="mt-2 space-y-1.5 text-[11px]">
              <div>
                <div className="flex justify-between text-rose-300">
                  <span>HP</span>
                  <span>
                    {self.hp} / {self.maxHp}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded bg-stone-800">
                  <div
                    className="h-full bg-rose-600 transition-all"
                    style={{ width: `${percent(self.hp, self.maxHp)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sky-300">
                  <span>MP</span>
                  <span>
                    {self.mp} / {self.maxMp}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded bg-stone-800">
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${percent(self.mp, self.maxMp)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Top-Center: Selected Target Frame */}
          {selectedMonster && !selectedMonster.isDead && (
            <div className="absolute left-1/2 top-4 z-10 w-64 -translate-x-1/2 rounded-lg border border-rose-500/40 bg-stone-900/85 p-2.5 text-center backdrop-blur-sm">
              <div className="text-xs font-bold text-rose-300">
                Lv.{selectedMonster.level} {selectedMonster.name}
              </div>
              <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded bg-stone-800">
                <div
                  className="h-full bg-rose-600 transition-all"
                  style={{
                    width: `${percent(selectedMonster.hp, selectedMonster.maxHp)}%`,
                  }}
                />
              </div>
              <div className="mt-1 text-[10px] text-stone-300">
                {selectedMonster.hp} / {selectedMonster.maxHp} HP
              </div>
            </div>
          )}

          {/* Top-Right: Online & Controls */}
          <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-lg border border-stone-700/70 bg-stone-900/80 px-3 py-2 text-right text-xs text-stone-300 backdrop-blur-sm">
            <div className="font-semibold text-emerald-400">
              Online žaidėjų: {onlineCount}
            </div>
            <div className="mt-1 text-[11px] text-stone-400">
              Kairys pelės: eiti • Dešinys pelės: sukti kamerą • Ratukas: zoom
            </div>
          </div>

          {/* Bottom-Left: Chat */}
          <div className="absolute bottom-4 left-4 z-10 flex w-80 flex-col rounded-lg border border-stone-700/70 bg-stone-900/80 p-2.5 backdrop-blur-sm">
            <div className="mb-2 h-32 space-y-1 overflow-y-auto text-xs">
              {chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.type === "system" ? "text-amber-300/90" : "text-stone-200"
                  }
                >
                  <span className="font-semibold">{m.sender}:</span> {m.text}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSendChat} className="flex gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Rašyti į chatą..."
                className="flex-1 rounded border border-stone-700 bg-stone-800 px-2 py-1 text-xs text-white outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="rounded bg-amber-500 px-2.5 py-1 text-xs font-semibold text-stone-950 hover:bg-amber-400"
              >
                Siųsti
              </button>
            </form>
          </div>

          {/* Bottom-Center: Combat Log & Skill Hotbar */}
          <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2">
            {combatLog && (
              <div className="pointer-events-none rounded bg-black/75 px-3 py-1 text-xs font-medium text-amber-200 shadow">
                {combatLog}
              </div>
            )}
            <div className="flex gap-1.5 rounded-lg border border-amber-500/30 bg-stone-900/85 p-2 backdrop-blur-sm">
              <button
                type="button"
                onClick={() => handleAttack(1)}
                className="flex h-12 w-14 flex-col items-center justify-center rounded border border-stone-600 bg-stone-800 text-[10px] font-bold text-amber-300 hover:border-amber-400"
              >
                <span>[1]</span>
                <span>Ataka</span>
              </button>
              <button
                type="button"
                onClick={() => handleAttack(2)}
                className="flex h-12 w-14 flex-col items-center justify-center rounded border border-stone-600 bg-stone-800 text-[10px] font-bold text-sky-300 hover:border-sky-400"
              >
                <span>[2]</span>
                <span>Įgūdis</span>
              </button>
              <button
                type="button"
                onClick={handleUsePotion}
                className="flex h-12 w-16 flex-col items-center justify-center rounded border border-stone-600 bg-stone-800 text-[10px] font-bold text-emerald-300 hover:border-emerald-400"
              >
                <span>[3]</span>
                <span>Eliks. ({self.potions ?? 0})</span>
              </button>
            </div>
          </div>

          {/* Žuvimo ekranas – serveris atgaivina žaidėją automatiškai */}
          {self.hp <= 0 && (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-rose-950/55 backdrop-blur-[2px]">
              <div className="text-4xl font-black tracking-widest text-rose-200">
                ŽUVAI
              </div>
              <div className="mt-2 text-sm text-rose-100/80">
                Netrukus būsi atgaivintas turgaus aikštėje...
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
