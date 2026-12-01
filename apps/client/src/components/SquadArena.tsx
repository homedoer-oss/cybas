import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { CyberIcon } from "./CyberIcon";
import { ItemArtIcon } from "./ItemArtIcon";
import {
  CombatEvent,
  CombatSide,
  CombatUnitSnapshot,
  Placement,
  ServerWsMessage,
  TACTICAL_CHIPS,
  TacticalChipId,
  UNIT_CONFIGS,
  UNIT_IDS,
  UnitId,
  add,
  computeSquadPower,
  computeSquadSynergies,
  formatBigNum,
  fromString,
  getInventoryItemDef,
  getModuleConfig,
  getNormalizedPvpUnitStats,
  getUnitLevelUpgradeCost,
  getUnitStarUpgradeCores,
  gte,
  isUnitBuildingBuilt,
} from "@cyber-bastion/shared";
import {
  BattleHistoryItem,
  HydratedPlayerState,
  buildRoomWsUrl,
  createDuel,
  fetchBattleHistory,
  getUnitIconUrl,
  joinDuel,
  joinMatchmaking,
  leaveMatchmaking,
  upgradeUnit,
} from "../api";
import { useI18n } from "../i18n";
import { playUpgradeSfx, playVictorySfx } from "../sound";
import { hapticImpact, hapticNotify, hapticSelect, setClosingConfirmation, shareLink } from "../tma";
import { RewardAdButton } from "./RewardAdButton";

const ArenaPixiCanvas = lazy(() =>
  import("./ArenaPixiCanvas").then((m) => ({ default: m.ArenaPixiCanvas }))
);

const Unit3DModal = lazy(() =>
  import("./Unit3DModal").then((m) => ({ default: m.Unit3DModal }))
);

interface SquadArenaProps {
  token: string;
  state: HydratedPlayerState;
  initialDuelCode?: string | null;
  onStateChange: (next: HydratedPlayerState) => void;
  onRefreshState: () => Promise<void>;
  onError: (msg: string) => void;
}

export function SquadArena({
  token,
  state,
  initialDuelCode,
  onStateChange,
  onRefreshState,
  onError,
}: SquadArenaProps) {
  const { t, unitName, unitRole, moduleName, chipName, chipDesc, synergyName, synergyDesc, inventoryItemName } =
    useI18n();
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchElapsedSec, setSearchElapsedSec] = useState(0);
  const [duelCode, setDuelCode] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState(initialDuelCode ?? "");
  const [inspectUnitId, setInspectUnitId] = useState<UnitId | null>(null);
  const [history, setHistory] = useState<BattleHistoryItem[]>([]);

  // Active match state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [mySide, setMySide] = useState<CombatSide>("p1");
  const [phase, setPhase] = useState<"prep" | "combat" | "finished">("prep");
  const [round, setRound] = useState(1);
  const [maxUnits, setMaxUnits] = useState(3);
  const [deadlineTs, setDeadlineTs] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(15);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [opponentName, setOpponentName] = useState("");
  const [selectedUnit, setSelectedUnit] = useState<UnitId>("shield_guard");
  const [selectedChip, setSelectedChip] = useState<TacticalChipId>("orbital_shield");
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [lastOpponentPlacements, setLastOpponentPlacements] = useState<Placement[]>([]);
  const [myReady, setMyReady] = useState(false);
  const [opponentReady, setOpponentReady] = useState(false);
  const [hasPendingOutcome, setHasPendingOutcome] = useState(false);
  const [combatData, setCombatData] = useState<{
    p1Units: CombatUnitSnapshot[];
    p2Units: CombatUnitSnapshot[];
    events: CombatEvent[];
  } | null>(null);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [matchResult, setMatchResult] = useState<{
    winnerSide: CombatSide | "draw";
    rewards: {
      mmrDelta: number;
      cores: number;
      idleBoostCreditsStr: string;
      droppedItemId?: string;
    };
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const phaseRef = useRef<"prep" | "combat" | "finished">(phase);
  const mySideRef = useRef<CombatSide>(mySide);
  const playbackDoneRef = useRef(true);
  const queuedPrepRef = useRef<Extract<ServerWsMessage, { type: "phase_prep" }> | null>(null);
  const queuedMatchEndRef = useRef<Extract<ServerWsMessage, { type: "match_end" }> | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  function applyPhasePrep(msg: Extract<ServerWsMessage, { type: "phase_prep" }>) {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    phaseRef.current = "prep";
    playbackDoneRef.current = true;
    queuedPrepRef.current = null;
    setHasPendingOutcome(false);
    setRound(msg.round);
    setPhase("prep");
    setDeadlineTs(msg.deadlineTs);
    setMaxUnits(msg.maxUnits);
    setScores(msg.scores);
    setSelectedChip(msg.myChip);
    setLastOpponentPlacements(msg.lastOpponentPlacements);
    setMyReady(false);
    setOpponentReady(false);
    setCombatData(null);
  }

  function applyMatchEnd(msg: Extract<ServerWsMessage, { type: "match_end" }>) {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    phaseRef.current = "finished";
    playbackDoneRef.current = true;
    queuedMatchEndRef.current = null;
    setHasPendingOutcome(false);
    setPhase("finished");
    setScores(msg.scores);
    setMatchResult({ winnerSide: msg.winnerSide, rewards: msg.rewards });
    if (msg.winnerSide === mySideRef.current) playVictorySfx();
    hapticNotify(msg.winnerSide === mySideRef.current ? "success" : "warning");
    void onRefreshState();
  }

  function finishCombatPlayback(immediate = false) {
    playbackDoneRef.current = true;
    const endMsg = queuedMatchEndRef.current;
    const prepMsg = queuedPrepRef.current;
    if (!endMsg && !prepMsg) return;

    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    const delay = immediate ? 0 : 750;
    if (delay === 0) {
      if (endMsg) applyMatchEnd(endMsg);
      else if (prepMsg) applyPhasePrep(prepMsg);
      return;
    }
    transitionTimerRef.current = window.setTimeout(() => {
      transitionTimerRef.current = null;
      if (queuedMatchEndRef.current) applyMatchEnd(queuedMatchEndRef.current);
      else if (queuedPrepRef.current) applyPhasePrep(queuedPrepRef.current);
    }, delay);
  }
  const credits = add(fromString(state.tycoon.creditsStr), fromString(state.tycoon.pendingStr));
  const battleUnits = state.units.filter(
    (u) => u.unlocked && isUnitBuildingBuilt(state.tycoon.modules, u.unitId)
  );
  const squadPower = computeSquadPower(battleUnits);
  const activeSelectedUnit: UnitId = battleUnits.some((u) => u.unitId === selectedUnit)
    ? selectedUnit
    : (battleUnits[0]?.unitId ?? "shield_guard");

  useEffect(() => {
    if (roomId) return;
    let active = true;
    fetchBattleHistory(token)
      .then((res) => {
        if (active) setHistory(res.history);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, roomId]);

  useEffect(() => {
    setClosingConfirmation(Boolean(roomId && phase !== "finished"));
    return () => setClosingConfirmation(false);
  }, [roomId, phase]);

  useEffect(() => {
    if (!roomId || phase !== "prep") return;
    const id = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((deadlineTs - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(id);
  }, [roomId, phase, deadlineTs]);

  useEffect(() => {
    if (!roomId) return;
    const ws = new WebSocket(buildRoomWsUrl(roomId, token));
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data as string) as ServerWsMessage;
      if (msg.type === "room_state") {
        mySideRef.current = msg.mySide;
        phaseRef.current = msg.phase;
        playbackDoneRef.current = true;
        queuedPrepRef.current = null;
        queuedMatchEndRef.current = null;
        setHasPendingOutcome(false);
        setMySide(msg.mySide);
        setRound(msg.round);
        setPhase(msg.phase);
        setDeadlineTs(msg.deadlineTs);
        setMaxUnits(msg.maxUnits);
        setScores(msg.scores);
        setOpponentName(msg.opponentName);
        setPlacements(msg.myPlacements);
        setSelectedChip(msg.myChip);
        setLastOpponentPlacements(msg.lastOpponentPlacements);
        setMyReady(msg.myReady);
        setOpponentReady(msg.opponentReady);
      } else if (msg.type === "phase_prep") {
        if (phaseRef.current === "combat" && !playbackDoneRef.current) {
          queuedPrepRef.current = msg;
          setHasPendingOutcome(true);
        } else {
          applyPhasePrep(msg);
        }
      } else if (msg.type === "opponent_ready") {
        setOpponentReady(msg.ready);
      } else if (msg.type === "phase_combat") {
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
          transitionTimerRef.current = null;
        }
        phaseRef.current = "combat";
        playbackDoneRef.current = false;
        queuedPrepRef.current = null;
        queuedMatchEndRef.current = null;
        setHasPendingOutcome(false);
        setPhase("combat");
        setCombatData({ p1Units: msg.p1Units, p2Units: msg.p2Units, events: msg.events });
        hapticImpact("heavy");
      } else if (msg.type === "match_end") {
        if (phaseRef.current === "combat" && !playbackDoneRef.current) {
          queuedMatchEndRef.current = msg;
          setHasPendingOutcome(true);
        } else {
          applyMatchEnd(msg);
        }
      } else if (msg.type === "error") {
        onError(msg.message);
      }
    };

    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      ws.close();
      wsRef.current = null;
    };
  }, [roomId, token]);

  async function startRankedSearch(allowBotImmediately = false) {
    setBusy(true);
    try {
      const res = await joinMatchmaking(token, allowBotImmediately);
      if (res.status === "matched") {
        setSearching(false);
        setMatchResult(null);
        setRoomId(res.roomId);
      } else {
        setSearching(true);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : t("arenaMatchmakingFailed"));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!searching) {
      setSearchElapsedSec(0);
      return;
    }
    let cancelled = false;
    setSearchElapsedSec(0);
    const tickId = window.setInterval(() => {
      setSearchElapsedSec((s) => s + 1);
    }, 1000);
    const pollId = window.setInterval(async () => {
      try {
        const res = await joinMatchmaking(token, false);
        if (!cancelled && res.status === "matched") {
          setSearching(false);
          setMatchResult(null);
          setRoomId(res.roomId);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2000);

    const botTimer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        const res = await joinMatchmaking(token, true);
        if (!cancelled && res.status === "matched") {
          setSearching(false);
          setMatchResult(null);
          setRoomId(res.roomId);
        }
      } catch (err) {
        if (!cancelled) onError(err instanceof Error ? err.message : t("arenaBotMatchFailed"));
      }
    }, 10_000);

    return () => {
      cancelled = true;
      window.clearInterval(tickId);
      window.clearInterval(pollId);
      window.clearTimeout(botTimer);
    };
  }, [searching, token]);

  function toggleCell(x: number, displayY: number) {
    if (phase !== "prep" || myReady) return;
    const serverY = mySide === "p1" ? displayY : 3 - displayY;
    const existingIdx = placements.findIndex((p) => p.x === x && p.y === serverY);
    let next: Placement[];

    if (existingIdx >= 0) {
      next = placements.filter((_, i) => i !== existingIdx);
    } else {
      const withoutUnit = placements.filter((p) => p.unitId !== activeSelectedUnit);
      if (withoutUnit.length >= maxUnits) {
        onError(t("arenaMaxUnitsError", { max: maxUnits, round }));
        return;
      }
      next = [...withoutUnit, { unitId: activeSelectedUnit, x, y: serverY }];
    }
    setPlacements(next);
    hapticSelect();
    wsRef.current?.send(JSON.stringify({ type: "place_units", round, placements: next }));
  }

  function sendReady() {
    if (!wsRef.current || myReady) return;
    setMyReady(true);
    hapticImpact("medium");
    wsRef.current.send(JSON.stringify({ type: "ready", round }));
  }

  if (roomId) {
    return (
      <section className="tab-content arena-view">
        <div className="card arena-header">
          <div className="row-between">
            <span>{t("arenaRound", { round })}</span>
            <strong>
              {t("arenaYou")} {mySide === "p1" ? scores.p1 : scores.p2} :{" "}
              {mySide === "p1" ? scores.p2 : scores.p1} {opponentName || t("arenaOpponent")}
            </strong>
            <span>
              {phase === "prep" ? (
                <>
                  <CyberIcon name="timer" size={13} />
                  <span>{secondsLeft}{t("unitSec")}</span>
                </>
              ) : phase === "combat" ? (
                <>
                  <CyberIcon name="arena" size={13} />
                  <span>{t("arenaCombat")}</span>
                </>
              ) : (
                <>
                  <CyberIcon name="flag" size={13} />
                  <span>{t("arenaFinal")}</span>
                </>
              )}
            </span>
          </div>
        </div>

        {phase === "prep" && (
          <>
            <div className="grid-4x4">
              {[0, 1, 2, 3].map((dy) =>
                [0, 1, 2, 3].map((dx) => {
                  const isMine = dy >= 2;
                  const serverY = mySide === "p1" ? dy : 3 - dy;
                  const placed = isMine ? placements.find((p) => p.x === dx && p.y === serverY) : null;
                  const enemyGhost = !isMine
                    ? lastOpponentPlacements.find((p) => p.x === dx && p.y === serverY)
                    : null;
                  return (
                    <button
                      key={`${dx}-${dy}`}
                      type="button"
                      disabled={!isMine || myReady}
                      onClick={() => isMine && toggleCell(dx, dy)}
                      className={`grid-cell ${isMine ? "mine" : "enemy"} ${placed ? "occupied" : ""}`}
                    >
                      {placed ? (
                        <img
                          className="grid-unit-img"
                          src={getUnitIconUrl(placed.unitId)}
                          alt={unitName(placed.unitId)}
                        />
                      ) : enemyGhost ? (
                        <img
                          className="grid-unit-img enemy-ghost"
                          src={getUnitIconUrl(enemyGhost.unitId)}
                          alt=""
                          title={t("arenaEnemyGhostTitle")}
                        />
                      ) : isMine ? (
                        "+"
                      ) : (
                        ""
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {computeSquadSynergies(placements.map((p) => p.unitId)).length > 0 && (
              <div className="synergy-strip">
                {computeSquadSynergies(placements.map((p) => p.unitId)).map((syn) => (
                  <span key={syn.id} className="tag">
                    <CyberIcon name="spark" size={12} />
                    <span>{synergyName(syn.id)}: {synergyDesc(syn.id)}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="chip-row">
              {TACTICAL_CHIPS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  disabled={myReady}
                  title={chipDesc(ch.id)}
                  className={`chip ${selectedChip === ch.id ? "active" : ""}`}
                  onClick={() => {
                    setSelectedChip(ch.id);
                    hapticSelect();
                    wsRef.current?.send(JSON.stringify({ type: "select_chip", round, chipId: ch.id }));
                  }}
                >
                  <CyberIcon name="energy" size={13} />
                  <span>{chipName(ch.id)}</span>
                </button>
              ))}
            </div>

            <div className="roster-strip">
              {battleUnits.map((u) => (
                <button
                  key={u.unitId}
                  type="button"
                  className={`chip chip-xs ${activeSelectedUnit === u.unitId ? "active" : ""}`}
                  onClick={() => setSelectedUnit(u.unitId)}
                >
                  <img
                    className="chip-icon"
                    src={getUnitIconUrl(u.unitId)}
                    alt=""
                  />
                  {unitName(u.unitId)} (Lv.{u.level})
                </button>
              ))}
            </div>

            <div className="row-between">
              <span className="card-sub">
                {t("arenaPlaced", { count: placements.length, max: maxUnits })} •{" "}
                {opponentReady ? t("arenaOpponentReady") : t("arenaWaitingOpponent")}
              </span>
              <button className="btn btn-primary" disabled={myReady} onClick={sendReady}>
                {myReady ? t("arenaReadyDone") : t("arenaToBattle")}
              </button>
            </div>
          </>
        )}

        {phase === "combat" && combatData && (() => {
          const allUnits = [...combatData.p1Units, ...combatData.p2Units];
          const dmgByActor = new Map<string, number>();
          const healByActor = new Map<string, number>();
          for (const ev of combatData.events) {
            if (ev.type === "damage" && ev.actorId) {
              dmgByActor.set(ev.actorId, (dmgByActor.get(ev.actorId) ?? 0) + ev.amount);
            } else if (ev.type === "heal") {
              healByActor.set(ev.actorId, (healByActor.get(ev.actorId) ?? 0) + ev.amount);
            }
          }
          const myUnits = allUnits
            .filter((u) => u.side === mySide)
            .map((u) => ({
              unit: u,
              dmg: dmgByActor.get(u.instanceId) ?? 0,
              heal: healByActor.get(u.instanceId) ?? 0,
            }))
            .sort((a, b) => b.dmg + b.heal - (a.dmg + a.heal));
          const maxScore = Math.max(1, ...myUnits.map((x) => x.dmg + x.heal));

          return (
            <div className="combat-wrap">
              <Suspense fallback={<div className="card" style={{ padding: 24, textAlign: "center" }}>{t("initializing")}</div>}>
                <ArenaPixiCanvas
                  mySide={mySide}
                  p1Units={combatData.p1Units}
                  p2Units={combatData.p2Units}
                  events={combatData.events}
                  speedMultiplier={speedMult}
                  onPlaybackComplete={() => finishCombatPlayback(false)}
                />
              </Suspense>
              <div className="row-gap" style={{ justifyContent: "center" }}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSpeedMult((s) => (s === 1 ? 2 : 1))}
                >
                  {t("arenaSpeed", { mult: speedMult })}
                </button>
                {hasPendingOutcome && (
                  <button
                    className="btn btn-accent btn-sm"
                    onClick={() => finishCombatPlayback(true)}
                  >
                    {t("arenaSkipPlayback")}
                  </button>
                )}
              </div>
              {myUnits.length > 0 && (
                <div className="card battle-summary" style={{ width: "100%" }}>
                  <div className="card-title inline-icon-label" style={{ marginBottom: 6 }}>
                    <CyberIcon name="stats" size={15} />
                    <span>{t("arenaSquadStats", { round })}</span>
                  </div>
                  {myUnits.map(({ unit, dmg, heal }, idx) => {
                    const pct = Math.round(((dmg + heal) / maxScore) * 100);
                    return (
                      <div key={unit.instanceId} className="battle-stat-row">
                        <div className="row-between">
                          <span className="battle-stat-name inline-icon-label" style={{ gap: 4 }}>
                            {idx === 0 && dmg + heal > 0 && <CyberIcon name="trophy" size={13} />}
                            <span>{unitName(unit.unitId)}</span>
                          </span>
                          <span className="card-sub inline-icon-label" style={{ gap: 6 }}>
                            <span className="inline-icon-label" style={{ gap: 2 }}>
                              <CyberIcon name="weapon" size={12} />
                              <span>{dmg}</span>
                            </span>
                            {heal > 0 && (
                              <span className="inline-icon-label" style={{ gap: 2 }}>
                                <CyberIcon name="heart" size={12} />
                                <span>{heal}</span>
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="battle-stat-bar">
                          <div className="battle-stat-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {matchResult && (
          <div className="card result-card">
            <h3 className="inline-icon-label" style={{ justifyContent: "center", gap: 6 }}>
              {matchResult.winnerSide === mySide ? (
                <>
                  <CyberIcon name="trophy" size={18} />
                  <span>{t("arenaVictory")}</span>
                </>
              ) : matchResult.winnerSide === "draw" ? (
                <>
                  <CyberIcon name="handshake" size={18} />
                  <span>{t("arenaDraw")}</span>
                </>
              ) : (
                <>
                  <CyberIcon name="boom" size={18} />
                  <span>{t("arenaDefeat")}</span>
                </>
              )}
            </h3>
            <p className="inline-icon-label" style={{ justifyContent: "center", flexWrap: "wrap", gap: 4 }}>
              <span>
                {t("arenaRewardsLine", {
                  mmr:
                    matchResult.rewards.mmrDelta >= 0
                      ? `+${matchResult.rewards.mmrDelta}`
                      : matchResult.rewards.mmrDelta,
                  cores: matchResult.rewards.cores,
                  boost: formatBigNum(fromString(matchResult.rewards.idleBoostCreditsStr)),
                })}
              </span>
              <CyberIcon name="core" size={13} />
            </p>
            {matchResult.rewards.droppedItemId && (() => {
              const drop = getInventoryItemDef(matchResult.rewards.droppedItemId);
              if (!drop) return null;
              return (
                <div className="match-loot-pill">
                  <CyberIcon name="gift" size={14} />
                  <span>{t("arenaLootDrop")}</span>
                  <ItemArtIcon
                    itemId={drop.id}
                    alt=""
                    className="chip-icon"
                    fallback={<CyberIcon name="storage" size={14} />}
                  />
                  <strong>{inventoryItemName(drop.id, drop.nameUk)}</strong>
                </div>
              );
            })()}
            <button
              className="btn btn-primary"
              onClick={() => {
                setRoomId(null);
                setMatchResult(null);
                setCombatData(null);
              }}
            >
              {t("arenaReturnBase")}
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="tab-content">
      <div className="card play-card">
        <div className="row-between">
          <div className="card-title">{t("arenaTitle")}</div>
          <span className="tag inline-icon-label" style={{ gap: 4 }}>
            <CyberIcon name="arena" size={12} />
            <span>{t("arenaSquadPower", { power: squadPower })}</span>
          </span>
        </div>
        <p className="card-sub inline-icon-label" style={{ gap: 4, flexWrap: "wrap" }}>
          <span>{t("arenaSubtitle")}</span>
          <CyberIcon name="core" size={12} />
        </p>
        {searching ? (
          <div className="matchmaking-radar">
            <div className="radar-header">
              <div className="radar-scanner" aria-hidden="true">
                <div className="radar-pulse" />
                <div className="radar-sweep" />
                <div className="radar-core">
                  <CyberIcon name="arena" size={18} />
                </div>
              </div>
              <div className="min-w-0" style={{ flex: 1 }}>
                <div className="row-between">
                  <span className="radar-title">{t("arenaSearching")}</span>
                  <span className="tag">
                    00:{String(searchElapsedSec).padStart(2, "0")}
                  </span>
                </div>
                <div className="card-sub" style={{ marginTop: 2 }}>
                  {t("arenaSearchingSub", { power: squadPower })}
                </div>
                <div className="progress-track" style={{ marginTop: 6 }}>
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, Math.round((searchElapsedSec / 10) * 100))}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="row-gap" style={{ justifyContent: "flex-end" }}>
              <button className="btn btn-accent btn-sm" onClick={() => startRankedSearch(true)}>
                <CyberIcon name="ai" size={14} />
                <span>{t("arenaFightAiNow")}</span>
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  setSearching(false);
                  await leaveMatchmaking(token);
                }}
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        ) : (
          <div className="play-buttons">
            <button
              className="btn btn-primary"
              disabled={busy || state.user.energy < 1}
              onClick={() => startRankedSearch(false)}
            >
              <CyberIcon name="arena" size={16} />
              <span>{t("arenaRankedBtn")}</span>
              <CyberIcon name="energy" size={14} />
            </button>
            <button
              className="btn btn-accent"
              disabled={busy || state.user.energy < 1}
              onClick={() => startRankedSearch(true)}
            >
              <CyberIcon name="ai" size={16} />
              <span>{t("arenaAiBtn")}</span>
              <CyberIcon name="energy" size={14} />
            </button>
          </div>
        )}
        {!searching && state.user.energy < state.user.maxEnergy && (
          <div className="row-gap" style={{ marginTop: 8, justifyContent: "center" }}>
            <RewardAdButton
              token={token}
              kind="energy"
              className={`btn btn-sm ${state.user.energy < 1 ? "btn-accent" : "btn-ghost"}`}
              onStateChange={onStateChange}
              onError={onError}
            />
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">{t("arenaDuelTitle")}</div>
        <div className="row-gap">
          <button
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              const res = await createDuel(token);
              setDuelCode(res.code);
              shareLink(
                `https://t.me/cyber_bastion_bot/game?startapp=duel_${res.code}`,
                t("arenaDuelShareText", { code: res.code })
              );
            }}
          >
            {t("arenaCreateDuel")}
          </button>
          {duelCode && <span className="tag">{t("arenaDuelCodeTag", { code: duelCode })}</span>}
        </div>
        <div className="row-gap" style={{ marginTop: 8 }}>
          <input
            className="input"
            placeholder={t("arenaDuelPlaceholder")}
            value={joinCodeInput}
            onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
          />
          <button
            className="btn btn-primary btn-sm"
            disabled={!joinCodeInput.trim()}
            onClick={async () => {
              try {
                const res = await joinDuel(token, joinCodeInput.trim());
                setRoomId(res.roomId);
              } catch (err) {
                onError(err instanceof Error ? err.message : t("arenaInvalidDuelCode"));
              }
            }}
          >
            {t("arenaJoinDuel")}
          </button>
        </div>
      </div>

      <div className="units-grid-header row-between">
        <span className="card-title">{t("arenaDronesHeader")}</span>
        <span className="card-sub">{t("arenaClickFor3d")}</span>
      </div>

      <div className="units-grid-3x3">
        {UNIT_IDS.map((uid) => {
          const cfg = UNIT_CONFIGS[uid];
          const uName = unitName(uid);
          const unit = state.units.find((u) => u.unitId === uid) ?? {
            unitId: uid,
            level: 1,
            stars: 1,
            unlocked: false,
            equipped: {},
            ownedMods: [],
          };
          const stats = getNormalizedPvpUnitStats(uid, unit.level, unit.stars, unit.equipped);
          const cost = getUnitLevelUpgradeCost(uid, unit.level, unit.unlocked);
          const buildingBuilt = isUnitBuildingBuilt(state.tycoon.modules, uid);
          const reqBuildingCfg = getModuleConfig(cfg.requiredModuleId);
          const reqBuildingName = moduleName(reqBuildingCfg.id);
          const lockedByBuilding = !buildingBuilt;
          const canLevel = (!unit.unlocked ? !lockedByBuilding : true) && gte(credits, cost);
          const starCores = getUnitStarUpgradeCores(unit.stars);
          const canStar = unit.unlocked && unit.stars < 5 && state.user.cores >= starCores;

          return (
            <div
              key={uid}
              className={`card unit-grid-card ${unit.unlocked && buildingBuilt ? "" : "locked"}`}
            >
              <div className="unit-grid-top">
                <span className={`unit-grid-lv ${unit.unlocked && buildingBuilt ? "" : "is-locked"}`}>
                  {unit.unlocked ? `Lv.${unit.level}` : <CyberIcon name="lock" size={11} />}
                </span>
                <span className="unit-grid-stars" title={t("arenaStarsTitle", { stars: unit.stars })}>
                  <CyberIcon name="star" size={11} />
                  <span>{unit.stars}</span>
                </span>
              </div>

              <button
                type="button"
                className="unit-icon-btn unit-grid-icon-btn"
                title={t("mapView3dTitle", { name: uName })}
                aria-label={t("arenaOpen3dAria", { name: uName })}
                onClick={() => {
                  hapticSelect();
                  setInspectUnitId(uid);
                }}
              >
                <img
                  className="unit-icon unit-grid-icon"
                  src={getUnitIconUrl(uid)}
                  alt={uName}
                />
                <span className="unit-3d-badge">3D</span>
              </button>

              <div className="unit-grid-title truncate" title={uName}>
                {uName}
              </div>
              <div className="unit-grid-role">{unitRole(cfg.role)}</div>
              <div className="unit-grid-stats">
                <span className="inline-icon-label" style={{ gap: 2 }}>
                  <CyberIcon name="heart" size={11} />
                  <span>{stats.maxHp}</span>
                </span>
                <span>·</span>
                <span className="inline-icon-label" style={{ gap: 2 }}>
                  <CyberIcon name="weapon" size={11} />
                  <span>{stats.atk}</span>
                </span>
              </div>

              <div className="unit-grid-actions">
                {lockedByBuilding && (
                  <div
                    className="unit-grid-req truncate"
                    title={t("mod3dNeedBuilding", { name: reqBuildingName })}
                  >
                    <CyberIcon name="construct" size={10} />
                    <span className="truncate">{reqBuildingName}</span>
                  </div>
                )}
                <button
                  className="btn btn-accent btn-xs-grid"
                  disabled={busy || !canLevel}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await upgradeUnit(token, uid, "level");
                      onStateChange(res.state);
                      playUpgradeSfx();
                      hapticSelect();
                    } catch (err) {
                      onError(err instanceof Error ? err.message : t("actionFailed"));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {unit.unlocked ? (
                    `Lv+ · ${formatBigNum(cost)}`
                  ) : lockedByBuilding ? (
                    <>
                      <span>{t("arenaBuildingLocked")}</span>
                      <CyberIcon name="lock" size={11} />
                    </>
                  ) : (
                    `${t("arenaHire")} · ${formatBigNum(cost)}`
                  )}
                </button>
                {unit.unlocked && unit.stars < 5 && (
                  <button
                    className="btn btn-cores btn-xs-grid"
                    disabled={busy || !canStar}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await upgradeUnit(token, uid, "star");
                        onStateChange(res.state);
                        hapticImpact("medium");
                      } catch (err) {
                        onError(err instanceof Error ? err.message : t("actionFailed"));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <CyberIcon name="star" size={11} />
                    <span>{starCores}</span>
                    <CyberIcon name="core" size={11} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="card-title">{t("arenaHistoryTitle")}</div>
        {history.length === 0 ? (
          <div className="card-sub" style={{ marginTop: 6 }}>
            {t("arenaHistoryEmpty")}
          </div>
        ) : (
          <div style={{ marginTop: 6 }}>
            {history.slice(0, 8).map((h) => {
              const badgeCls =
                h.result === "win"
                  ? "history-win"
                  : h.result === "loss"
                  ? "history-loss"
                  : "history-draw";
              const resultLabel =
                h.result === "win"
                  ? t("arenaHistoryWin")
                  : h.result === "loss"
                  ? t("arenaHistoryLoss")
                  : t("arenaHistoryDraw");
              return (
                <div key={h.matchId} className="history-row">
                  <div className="inline-icon-label min-w-0" style={{ gap: 6 }}>
                    <span className={`history-badge ${badgeCls}`}>{resultLabel}</span>
                    <span className="truncate">{h.opponentName}</span>
                    <span className="card-sub">
                      ({h.myRounds}:{h.oppRounds})
                    </span>
                  </div>
                  <div className="inline-icon-label nowrap" style={{ gap: 6 }}>
                    <span>{h.mmrDelta >= 0 ? `+${h.mmrDelta}` : h.mmrDelta} MMR</span>
                    {h.coresReward > 0 && (
                      <span className="inline-icon-label" style={{ gap: 2 }}>
                        +{h.coresReward}
                        <CyberIcon name="core" size={11} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {inspectUnitId && (() => {
        const inspected = state.units.find((u) => u.unitId === inspectUnitId);
        return (
          <Suspense
            fallback={
              <div className="modal-backdrop">
                <div className="card modal-card">{t("loading3dViewer")}</div>
              </div>
            }
          >
            <Unit3DModal
              token={token}
              unitId={inspectUnitId}
              level={inspected?.level ?? 1}
              stars={inspected?.stars ?? 1}
              unlocked={inspected?.unlocked ?? false}
              equipped={inspected?.equipped ?? {}}
              ownedMods={inspected?.ownedMods ?? []}
              modules={state.tycoon.modules}
              inventory={state.inventory ?? []}
              playerCores={state.user.cores}
              onStateChange={onStateChange}
              onError={onError}
              onClose={() => setInspectUnitId(null)}
            />
          </Suspense>
        );
      })()}
    </section>
  );
}
