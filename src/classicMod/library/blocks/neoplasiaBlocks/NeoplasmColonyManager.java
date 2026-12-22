package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.Events;
import arc.func.Cons;
import arc.math.Mathf;
import arc.math.geom.Point2;
import arc.math.geom.Vec2;
import arc.struct.IntFloatMap;
import arc.struct.IntSeq;
import arc.util.Log;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RFx;
import classicMod.content.RUnitTypes;
import classicMod.content.RVars;
import mindustry.Vars;
import mindustry.entities.Units;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Call;
import mindustry.gen.Groups;
import mindustry.gen.Unit;
import mindustry.io.SaveFileReader;
import mindustry.io.SaveVersion;
import mindustry.type.UnitType;
import mindustry.world.Tile;

import java.io.*;
import java.util.Arrays;

/**
 * Central biological nervous system for each Neoplasm team.
 * Tracks colony maturity stages (1-4), split Ground vs. Air global death-avoidance threat grids,
 * adaptive brood counter-picking, coordinated assault waves, adrenal surges, artery self-healing,
 * thermal tile cauterization, full save/load persistence, and multiplayer snapshot sync.
 */
public class NeoplasmColonyManager {
    private static final int CELL_SHIFT = 1; // 2x2 tile threat cells
    private static final int THREAT_RADIUS_CELLS = 5; // 10 tiles = 80px radius (160px killzone diameter)
    public static final float MAX_THREAT = 14f;
    public static final float CAUTERIZE_DURATION = 60f * 15f; // 15 seconds scorched earth block
    private static final float ADRENAL_DURATION = 60f * 15f; // 15 seconds
    private static final float ASSAULT_DURATION = 60f * 22f; // 22 seconds coordinated wave push
    private static final float HEAL_HINT_TTL = 60f * 20f;    // 20 seconds
    private static final int MAX_HEAL_HINTS = 48;
    private static final int MAX_CAUTERIZED = 512;
    private static final int SNAPSHOT_VERSION = 4;
    private static final int MAX_JS_BLOB_BYTES = 131072; // 128 KB cap for persisted JS state
    private static final String CHUNK_NAME = "neoplasm-colony-state";
    private static final String NET_PACKET = "neoplasm-sync";

    public static final int STRAIN_ADAPTIVE = 0;
    public static final int STRAIN_SWARM = 1;
    public static final int STRAIN_CHITIN = 2;
    public static final int STRAIN_PLAGUE = 3;

    public static final int ADAPT_BALANCED = 0;
    public static final int ADAPT_AIR = 1;
    public static final int ADAPT_SIEGE = 2;
    public static final int ADAPT_ANTI_TURRET = 3;
    public static final int ADAPT_ANTI_WATER = 4;
    public static final int ADAPT_ANTI_FIRE = 5;

    private static boolean initialized = false;
    private static volatile int gridW = 1, gridH = 1;
    /** Direct O(1), thread-safe team-ID indexed lookup (safe for background PathfinderCustom thread). */
    private static final ColonyState[] teamStates = new ColonyState[256];
    /** Packed tile pos -> expiry Time.time for tiles cauterized by fire/slag (blocks cord regrowth). */
    private static final IntFloatMap cauterizedTiles = new IntFloatMap();
    /** Lock-free per-cell cauterization counts for background PathfinderCustom thread. */
    private static volatile byte[] cauterizedCells = new byte[1];
    private static float lastDecayTime = 0f;
    private static float lastDecayRefreshTime = 0f;
    private static float lastNetSyncTime = -999f;
    private static volatile boolean chunkLoadedThisWorld = false;

    /** Bridge hooks for persisting/restoring runtime JS state (evolution, creep, orbital charge) inside Mindustry save chunks. */
    public static volatile Runnable jsPreSaveHook = null;
    public static volatile String jsSaveBlob = "";
    private static volatile String pendingJsLoadBlob = "";

    public static void setJsPreSaveHook(Runnable hook) { jsPreSaveHook = hook; }
    public static void setJsSaveBlob(String blob) { jsSaveBlob = (blob != null) ? blob : ""; }
    public static String consumePendingJsLoadBlob() {
        String out = pendingJsLoadBlob;
        pendingJsLoadBlob = "";
        return out;
    }
    public static boolean hasPendingJsLoadBlob() {
        return pendingJsLoadBlob != null && !pendingJsLoadBlob.isEmpty();
    }

    public static int getGridW() { return gridW; }
    public static int getGridH() { return gridH; }
    public static int getCellShift() { return CELL_SHIFT; }
    public static IntFloatMap getCauterizedTiles() { return cauterizedTiles; }

    public static void forEachActiveColony(Cons<ColonyState> cons) {
        for (int i = 0; i < teamStates.length; i++) {
            ColonyState s = teamStates[i];
            if (s != null && (s.totalOrgans > 0 || s.hearts > 0)) {
                cons.get(s);
            }
        }
    }

    /** Returns the primary Neoplasm colony to show on the Live Colony Intel HUD (player's own colony if playing Neoplasm, else largest active colony). */
    public static ColonyState getPrimaryTrackedColony() {
        Team playerTeam = (Vars.player != null && Vars.player.team() != null)
                ? Vars.player.team()
                : (Vars.state != null && Vars.state.rules != null ? Vars.state.rules.defaultTeam : null);
        if (playerTeam != null && playerTeam.id >= 0 && playerTeam.id < teamStates.length) {
            ColonyState own = teamStates[playerTeam.id];
            if (own != null && (own.hearts > 0 || own.totalOrgans > 0)) {
                return own;
            }
        }
        ColonyState best = null;
        for (int i = 0; i < teamStates.length; i++) {
            ColonyState s = teamStates[i];
            if (s != null && (s.hearts > 0 || s.totalOrgans > 0)) {
                if (best == null || s.totalOrgans > best.totalOrgans) {
                    best = s;
                }
            }
        }
        return best;
    }

    public static class ColonyState {
        public final Team team;
        public volatile float[] groundThreat;
        public volatile float[] airThreat;

        public int hearts;
        public int drills;
        public int crafters;
        public int spawners;
        public int turrets;
        public int synapses;
        public int carapaces;
        public int cords;
        public int totalOrgans;
        public int combatUnits;

        public int stage = 1;
        public float adrenalCharge = 0f;
        public float adrenalTime = 0f;
        public float assaultTime = 0f;
        public float lastSyncTime = -999f;

        /** Multi-axis rolling combat & elemental telemetry for extreme yet fair adaptability. */
        public float recentGroundLosses = 0f;
        public float recentAirLosses = 0f;
        public float recentWaterHits = 0f;
        public float recentThermalHits = 0f;
        public float recentTurretLosses = 0f;

        /** Play-As-Neoplasm tactical hivemind directives (configured on Cardius Hearts / Synapse Nodes). */
        public boolean autoExpand = true;
        /** 0 = Auto waves, 1 = Hold & Rally, 2 = Force Assault. */
        public int waveDirective = 0;
        /** 0 = Adaptive, 1 = Ground Siege, 2 = Air & Support, 3 = Anti-Turret. */
        public int broodFocus = 0;
        /** When true, syncFromTeam() preserves the player-set rallyX/rallyY coordinates. */
        public boolean customRally = false;

        /** Alert deduplication state so players get crisp, non-spammy notifications. */
        public int lastAnnouncedStage = 1;
        public int lastAnnouncedBias = 0;
        public int lastAnnouncedAdapt = 0;

        /** Live 6-axis evolution summary & active tier badge lines bridged from na-evolution.js. */
        public volatile String evoSummaryLine = "";
        public volatile String evoTiersLine = "";
        /** Live Hive Rally phase & high-priority Rift/Trojan/Antigen HUD intel line (v2.7.0). */
        public volatile String rallyPhase = "";
        public volatile int rallyMustered = 0;
        public volatile int rallyTargetSize = 0;
        public volatile String intelAlertLine = "";

        /** Runtime tactical directives bridged from na-tactics.js so native Java AI steers at 60 FPS without tether lag. */
        public volatile float breachX = -1f, breachY = -1f, breachExpire = 0f;
        public volatile float airFlankX = -1f, airFlankY = -1f, airFlankEnemyX = -1f, airFlankEnemyY = -1f;
        public volatile boolean airFlankActive = false;
        public volatile float sanctX = -1f, sanctY = -1f;

        /** Forward frontier rally point for coordinated assault waves. */
        public float rallyX = -1f, rallyY = -1f;

        /** Packed tile pos -> expiry Time.time for cords destroyed by combat that should regrow. */
        public final IntFloatMap healHints = new IntFloatMap();

        public ColonyState(Team team) {
            this.team = team;
            int sz = Math.max(1, gridW * gridH);
            this.groundThreat = new float[sz];
            this.airThreat = new float[sz];
        }

        public void resizeGrid(int w, int h) {
            int size = Math.max(1, w * h);
            if (groundThreat == null || groundThreat.length != size) {
                groundThreat = new float[size];
            } else {
                Arrays.fill(groundThreat, 0f);
            }
            if (airThreat == null || airThreat.length != size) {
                airThreat = new float[size];
            } else {
                Arrays.fill(airThreat, 0f);
            }
            healHints.clear();
            hearts = drills = crafters = spawners = turrets = synapses = carapaces = cords = totalOrgans = combatUnits = 0;
            stage = 1;
            lastAnnouncedStage = 1;
            lastAnnouncedBias = 0;
            lastAnnouncedAdapt = 0;
            evoSummaryLine = "";
            evoTiersLine = "";
            rallyPhase = "";
            rallyMustered = 0;
            rallyTargetSize = 0;
            intelAlertLine = "";
            breachX = breachY = -1f;
            breachExpire = 0f;
            airFlankX = airFlankY = airFlankEnemyX = airFlankEnemyY = -1f;
            airFlankActive = false;
            sanctX = sanctY = -1f;
            adrenalCharge = 0f;
            adrenalTime = 0f;
            assaultTime = 0f;
            recentGroundLosses = 0f;
            recentAirLosses = 0f;
            recentWaterHits = 0f;
            recentThermalHits = 0f;
            recentTurretLosses = 0f;
            autoExpand = true;
            waveDirective = 0;
            broodFocus = 0;
            customRally = false;
            rallyX = rallyY = -1f;
            lastSyncTime = -999f;
        }

        public boolean isAdrenalActive() {
            return adrenalTime > 0f;
        }

        public boolean isAssaultActive() {
            if (waveDirective == 2) return true;
            if (waveDirective == 1) return adrenalTime > 0f;
            return !NeoplasmSettings.coordinatedAssaults || adrenalTime > 0f || assaultTime > 0f;
        }

        public int rallyThreshold() {
            return Math.max(4, 3 + stage * 2);
        }

        public int unitBudget() {
            int base = Mathf.clamp(6 + hearts * 8 + spawners * 2, 10, 56);
            return Mathf.clamp(Math.round(base * NeoplasmSettings.unitBudgetScale * NeoplasmSettings.difficultyBudgetMult()), 8, 120);
        }

        public void syncFromTeam() {
            if (team == null || team.data() == null || team.data().buildings == null) return;
            int h = 0, d = 0, cr = 0, sp = 0, tu = 0, sy = 0, ca = 0, co = 0, all = 0;

            Building enemyCore = null;
            if (Vars.indexer != null) {
                var enemyCores = Vars.indexer.getEnemy(team, mindustry.world.meta.BlockFlag.core);
                if (enemyCores != null && !enemyCores.isEmpty()) {
                    enemyCore = enemyCores.first();
                }
            }

            float bestRallyScore = Float.MAX_VALUE;
            float rx = -1f, ry = -1f;
            float fallbackHeartX = -1f, fallbackHeartY = -1f;
            float fallbackSynX = -1f, fallbackSynY = -1f;

            var blds = team.data().buildings;
            for (int i = 0; i < blds.size; i++) {
                Building b = blds.get(i);
                if (b == null || !b.isValid()) continue;
                if (b instanceof NeoplasmBlock.NeoplasmBuilding) {
                    all++;
                    if (b instanceof CausticHeart.HeartBuilding) {
                        h++;
                        if (fallbackHeartX < 0f) {
                            fallbackHeartX = b.x;
                            fallbackHeartY = b.y;
                        }
                    } else if (b instanceof CausticDrill.CausticDrillBuild) {
                        d++;
                    } else if (b instanceof CausticCrafter.CausticCrafterBuild) {
                        cr++;
                    } else if (b instanceof CausticSpawner.CausticSpawnerBuild) {
                        sp++;
                        if (enemyCore != null) {
                            float dst2 = Mathf.dst2(b.x, b.y, enemyCore.x, enemyCore.y);
                            if (dst2 < bestRallyScore) {
                                bestRallyScore = dst2;
                                rx = b.x;
                                ry = b.y;
                            }
                        } else if (rx < 0f) {
                            rx = b.x;
                            ry = b.y;
                        }
                    } else if (b instanceof CausticTurret.CausticTurretBuild) {
                        tu++;
                    } else if (b instanceof CausticSynapse.CausticSynapseBuild) {
                        sy++;
                        if (fallbackSynX < 0f) {
                            fallbackSynX = b.x;
                            fallbackSynY = b.y;
                        }
                    } else if (b instanceof CausticCarapace.CausticCarapaceBuild) {
                        ca++;
                    } else if (b instanceof CausticCord.CordBuild) {
                        co++;
                    }
                }
            }
            hearts = h;
            drills = d;
            crafters = cr;
            spawners = sp;
            turrets = tu;
            synapses = sy;
            carapaces = ca;
            cords = co;
            totalOrgans = all;

            if (sanctX < 0f) {
                if (fallbackSynX >= 0f) {
                    sanctX = fallbackSynX;
                    sanctY = fallbackSynY;
                } else if (fallbackHeartX >= 0f) {
                    sanctX = fallbackHeartX;
                    sanctY = fallbackHeartY;
                }
            }

            // Count living combat troops (excluding Vesicles, Mattes, Larvae, Scavengers, and Pore Missiles) for wave coordination.
            int combat = 0;
            for (Unit u : Groups.unit) {
                if (u != null && u.isValid() && u.team == team
                        && u.type != RUnitTypes.blob
                        && u.type != RUnitTypes.matte
                        && (u.type.name == null || (!u.type.name.equals("restored-mind-neoplasm-larva") && !u.type.name.equals("restored-mind-spore-scavenger")))
                        && u.type.weapons.size > 0
                        && !(u.type instanceof classicMod.library.unitType.MissileSmokeUnitType)) {
                    combat++;
                }
            }
            combatUnits = combat;

            if (!customRally) {
                if (rx >= 0f) {
                    if (enemyCore != null) {
                        // Rally ~80px forward of the forward-most brood pod toward the enemy core.
                        float ang = Mathf.angle(enemyCore.x - rx, enemyCore.y - ry);
                        rallyX = Mathf.clamp(rx + arc.math.Angles.trnsx(ang, 80f), 16f, Vars.world.unitWidth() - 16f);
                        rallyY = Mathf.clamp(ry + arc.math.Angles.trnsy(ang, 80f), 16f, Vars.world.unitHeight() - 16f);
                    } else {
                        rallyX = rx;
                        rallyY = ry;
                    }
                } else if (fallbackHeartX >= 0f) {
                    rallyX = fallbackHeartX;
                    rallyY = fallbackHeartY;
                }
            }

            // Organic colony maturation stages 1 -> 4 (distinct early-game cord & factory phase before mid/late arsenal)
            int newStage = 1;
            if ((drills >= 2 && spawners >= 3 && crafters >= 1 && totalOrgans >= 100)
                    || (hearts >= 2 && drills >= 2 && spawners >= 3 && totalOrgans >= 115)) newStage = 2;
            if ((hearts >= 2 && crafters >= 2 && spawners >= 6 && drills >= 5 && totalOrgans >= 200)
                    || (hearts >= 3 && drills >= 4 && spawners >= 6 && totalOrgans >= 220)) newStage = 3;
            if ((hearts >= 3 && crafters >= 2 && spawners >= 9 && drills >= 8 && totalOrgans >= 340)
                    || (hearts >= 4 && spawners >= 10 && totalOrgans >= 400)) newStage = 4;
            stage = Math.max(stage, newStage);
            if (hearts == 0) stage = 1;

            if (stage > lastAnnouncedStage && hearts > 0) {
                lastAnnouncedStage = stage;
                String stageMsg;
                if (stage == 2) {
                    stageMsg = "Neoplasm Colony entered Stage 2 (Skirmish & Light Industry) — T2 broods, bio-pumps & frontline defenses unlocked!";
                } else if (stage == 3) {
                    stageMsg = "Neoplasm Colony entered Stage 3 (Siege & Subterranean Warfare) — Bio-Aegis shields, artillery, rifts & drop-pods unlocked!";
                } else {
                    stageMsg = "Neoplasm Colony reached Stage 4 (Apex Overdrive) — T5 Apex Bosses & overcharged shields unleashed!";
                }
                NeoplasmOverlay.notifyEvent(team, stageMsg, true);
            }

            int adapt = getAdaptationMode(team);
            if (adapt != ADAPT_BALANCED && adapt != lastAnnouncedAdapt && hearts > 0 && broodFocus == 0) {
                lastAnnouncedAdapt = adapt;
                lastAnnouncedBias = getCounterBias(team);
                if (adapt == ADAPT_ANTI_FIRE) {
                    NeoplasmOverlay.notifyEvent(team,
                            bundleText("alert.neoplasm-adapt-fire", "Neoplasm adapting: mutating aerial broods to soar over thermal firebreaks!"), false);
                } else if (adapt == ADAPT_ANTI_WATER) {
                    NeoplasmOverlay.notifyEvent(team,
                            bundleText("alert.neoplasm-adapt-water", "Neoplasm adapting: growing long-range Lancers & Synapses to outrange water defenses!"), false);
                } else if (adapt == ADAPT_ANTI_TURRET) {
                    NeoplasmOverlay.notifyEvent(team,
                            bundleText("alert.neoplasm-adapt-turret", "Neoplasm adapting: mutating siege breakers & Carapaces against turret walls!"), false);
                } else if (adapt == ADAPT_AIR) {
                    NeoplasmOverlay.notifyEvent(team,
                            bundleText("alert.neoplasm-adapt-air", "Neoplasm adapting: mutating aerial & anti-turret broods!"), false);
                } else if (adapt == ADAPT_SIEGE) {
                    NeoplasmOverlay.notifyEvent(team,
                            bundleText("alert.neoplasm-adapt-siege", "Neoplasm adapting: mutating armored ground siege broods!"), false);
                }
            }
        }
    }

    private static String bundleText(String key, String fallback, Object... args) {
        if (Core.bundle != null && Core.bundle.has(key)) {
            return args.length == 0 ? Core.bundle.get(key) : Core.bundle.format(key, args);
        }
        String out = fallback;
        for (int i = 0; i < args.length; i++) {
            out = out.replace("{" + i + "}", String.valueOf(args[i]));
        }
        return out;
    }

    public static void init() {
        if (initialized) return;
        initialized = true;

        Events.on(EventType.ResetEvent.class, e -> {
            chunkLoadedThisWorld = false;
            resetWorld();
        });
        Events.on(EventType.WorldLoadBeginEvent.class, e -> {
            chunkLoadedThisWorld = false;
            resetWorld();
        });
        Events.on(EventType.WorldLoadEvent.class, e -> {
            if (chunkLoadedThisWorld) {
                chunkLoadedThisWorld = false;
                onPostChunkRestore();
            } else {
                resetWorld();
            }
        });
        Events.on(EventType.SaveLoadEvent.class, e -> {
            if (chunkLoadedThisWorld) {
                chunkLoadedThisWorld = false;
                onPostChunkRestore();
            }
        });

        // Register official Mindustry CustomChunk for seamless Save/Load & Multiplayer join snapshots!
        SaveVersion.addCustomChunk(CHUNK_NAME, new SaveFileReader.CustomChunk() {
            @Override
            public void write(DataOutput stream) throws IOException {
                writeSnapshot(stream);
            }

            @Override
            public void read(DataInput stream) throws IOException {
                readSnapshot(stream);
                chunkLoadedThisWorld = true;
            }

            @Override
            public boolean shouldWrite() {
                if (cauterizedTiles.size > 0) return true;
                for (int i = 0; i < teamStates.length; i++) {
                    ColonyState s = teamStates[i];
                    if (s != null && (s.totalOrgans > 0 || s.hearts > 0 || s.stage > 1 || hasAnyThreat(s))) {
                        return true;
                    }
                }
                if (jsPreSaveHook != null) {
                    try { jsPreSaveHook.run(); } catch (Throwable ignored) {}
                }
                return jsSaveBlob != null && !jsSaveBlob.isEmpty();
            }

            @Override
            public boolean writeNet() {
                return true;
            }
        });

        // Register lightweight live multiplayer sync handler on clients.
        Events.on(EventType.ClientLoadEvent.class, e -> {
            if (Vars.netClient != null) {
                Vars.netClient.addBinaryPacketHandler(NET_PACKET, data -> {
                    if (data == null || data.length == 0) return;
                    try (DataInputStream in = new DataInputStream(new ByteArrayInputStream(data))) {
                        readSnapshot(in);
                    } catch (Throwable err) {
                        Log.err("Failed to apply neoplasm-sync packet", err);
                    }
                });
            }
        });

        Events.on(EventType.UnitDestroyEvent.class, e -> {
            Unit u = e.unit;
            if (u == null || u.team == null) return;
            if (isNeoplasmTeam(u.team)) {
                String unm = u.type != null && u.type.name != null ? u.type.name : "";
                if (unm.startsWith("restored-mind-ferro-")) return;
                ColonyState state = get(u.team);
                boolean isLarva = unm.equals("restored-mind-neoplasm-larva");
                boolean isScav = unm.equals("restored-mind-spore-scavenger");
                boolean isNonCombat = isLarva || isScav || u.type == RUnitTypes.blob || u.type == RUnitTypes.matte;

                float weight;
                if (isLarva) {
                    weight = 0.35f;
                } else if (isScav) {
                    weight = 0.90f;
                } else if (u.type == RUnitTypes.blob) {
                    weight = 1.6f;
                } else if (u.type == RUnitTypes.matte) {
                    weight = 2.0f;
                } else {
                    // Unified HP- and tier-scaled weight covering Java base, Apex HJSON, and all 15 Infested Erekir units.
                    weight = Mathf.clamp(1.25f + u.maxHealth / 1200f, 1.35f, 5.2f);
                }

                int radCells = weight >= 3.8f ? 6 : 5;
                if (u.isFlying()) {
                    addAirThreat(u.team, u.x, u.y, weight, radCells);
                    if (state != null && !isNonCombat) {
                        float loss = Mathf.clamp(0.8f + u.maxHealth / 1200f, 0.9f, 2.5f);
                        state.recentAirLosses = Math.min(30f, state.recentAirLosses + loss);
                    }
                } else {
                    addGroundThreat(u.team, u.x, u.y, weight, radCells);
                    if (state != null && !isNonCombat) {
                        float loss = Mathf.clamp(0.8f + u.maxHealth / 1200f, 0.9f, 2.5f);
                        state.recentGroundLosses = Math.min(30f, state.recentGroundLosses + loss);
                    }
                }
                if (state != null && !isNonCombat
                        && Units.findEnemyTile(u.team, u.x, u.y, 140f,
                        b -> b.isValid() && b instanceof mindustry.world.blocks.defense.turrets.Turret.TurretBuild) != null) {
                    state.recentTurretLosses = Math.min(25f, state.recentTurretLosses + 1.35f);
                }
                chargeAdrenal(u.team, (isNonCombat ? 0.015f : 0.045f) * NeoplasmSettings.difficultyAdrenalMult());
            }
        });

        Events.on(EventType.BlockDestroyEvent.class, e -> {
            Tile tile = e.tile;
            if (tile == null || tile.build == null) return;
            if (tile.build instanceof NeoplasmBlock.NeoplasmBuilding nb && !nb.deathImminent()) {
                // Only record combat kills (not natural severance starvation) as threats and heal hints.
                Team team = nb.team;
                float amt = nb instanceof CausticHeart.HeartBuilding ? 5.5f : 1.8f;
                addGroundThreat(team, tile.worldx(), tile.worldy(), amt);
                chargeAdrenal(team, (nb instanceof CausticHeart.HeartBuilding ? 0.35f : 0.025f) * NeoplasmSettings.difficultyAdrenalMult());
                if (nb instanceof CausticCord.CordBuild) {
                    recordHealHint(team, tile);
                }
            }
        });
    }

    private static void onPostChunkRestore() {
        for (int i = 0; i < teamStates.length; i++) {
            ColonyState s = teamStates[i];
            if (s == null) continue;
            s.syncFromTeam();
            if (NeoplasmSettings.globalDeathAvoidance && hasAnyThreat(s) && RVars.pathfinderCustom != null) {
                RVars.pathfinderCustom.markThreatDirty(s.team);
            }
        }
    }

    private static boolean hasAnyThreat(ColonyState s) {
        if (s == null) return false;
        if (s.groundThreat != null) {
            for (float v : s.groundThreat) if (v > 0.05f) return true;
        }
        if (s.airThreat != null) {
            for (float v : s.airThreat) if (v > 0.05f) return true;
        }
        return false;
    }

    public static void resetWorld() {
        int w = Vars.world != null ? Vars.world.width() : 64;
        int h = Vars.world != null ? Vars.world.height() : 64;
        gridW = Math.max(1, (w + 1) >> CELL_SHIFT);
        gridH = Math.max(1, (h + 1) >> CELL_SHIFT);
        cauterizedTiles.clear();
        cauterizedCells = new byte[Math.max(1, gridW * gridH)];
        lastDecayTime = Time.time;
        lastDecayRefreshTime = Time.time;
        lastNetSyncTime = -999f;
        jsSaveBlob = "";
        pendingJsLoadBlob = "";
        for (int i = 0; i < teamStates.length; i++) {
            if (teamStates[i] != null) {
                teamStates[i].resizeGrid(gridW, gridH);
                teamStates[i] = null;
            }
        }
    }

    public static ColonyState get(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return null;
        ColonyState state = teamStates[team.id];
        if (state == null) {
            ensureGridDimensions();
            state = new ColonyState(team);
            teamStates[team.id] = state;
        }
        return state;
    }

    private static void ensureGridDimensions() {
        if (Vars.world == null) return;
        int expectedW = Math.max(1, (Vars.world.width() + 1) >> CELL_SHIFT);
        int expectedH = Math.max(1, (Vars.world.height() + 1) >> CELL_SHIFT);
        if (expectedW != gridW || expectedH != gridH) {
            gridW = expectedW;
            gridH = expectedH;
            cauterizedCells = new byte[Math.max(1, gridW * gridH)];
            rebuildCauterizedCells();
        }
    }

    public static boolean isNeoplasmTeam(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState state = teamStates[team.id];
        return state != null && state.totalOrgans > 0;
    }

    /** Returns true immediately when {@code team} owns any live Ferro-Nexus (zero scan delay, works on player defaultTeam). */
    public static boolean isFerroTeam(Team team) {
        if (team == null || Vars.indexer == null) return false;
        arc.struct.Seq<Building> cores = Vars.indexer.getFlagged(team, mindustry.world.meta.BlockFlag.core);
        if (cores == null) return false;
        for (int i = 0; i < cores.size; i++) {
            Building b = cores.get(i);
            if (b != null && !b.dead && b.block != null
                    && "restored-mind-ferro-nexus".equals(b.block.name)) {
                return true;
            }
        }
        return false;
    }

    /** Called by Hearts during update(); self-throttled per team so multiple Hearts don't double-tick. */
    public static void tickColony(Team team, CausticHeart.HeartBuilding caller) {
        ColonyState state = get(team);
        if (state == null) return;

        float now = Time.time;
        if (now - state.lastSyncTime >= 90f) {
            float dt = Math.min(Math.max(now - state.lastSyncTime, 0f), 180f);
            state.lastSyncTime = now;
            state.syncFromTeam();

            if (!Vars.net.client()) {
                if (state.adrenalTime > 0f) {
                    state.adrenalTime = Math.max(0f, state.adrenalTime - dt);
                } else {
                    // Calm organic adrenal build-up (~4-6 mins passively; faster when attacked by the player).
                    float passiveRate = (state.stage >= 2 ? (0.00022f * state.stage) : 0.00009f) * NeoplasmSettings.difficultyAdrenalMult();
                    state.adrenalCharge = Math.min(1f, state.adrenalCharge + dt * passiveRate);
                    if (state.adrenalCharge >= 1f && (state.spawners > 0 || state.drills > 0)) {
                        triggerAdrenalSurge(team, caller);
                    }
                }

                if (state.assaultTime > 0f) {
                    state.assaultTime = Math.max(0f, state.assaultTime - dt);
                } else if (NeoplasmSettings.coordinatedAssaults && state.waveDirective == 0 && state.combatUnits >= state.rallyThreshold()) {
                    launchAssaultWave(team, caller);
                }
            }

            // Expire old heal hints lazily.
            if (state.healHints.size > 0) {
                var keys = state.healHints.keys();
                IntSeq expired = null;
                while (keys.hasNext) {
                    int k = keys.next();
                    if (state.healHints.get(k, 0f) <= now) {
                        if (expired == null) expired = new IntSeq();
                        expired.add(k);
                    }
                }
                if (expired != null) {
                    for (int i = 0; i < expired.size; i++) state.healHints.remove(expired.get(i), 0f);
                }
            }
        }

        // Decay threat grids, multi-axis telemetry counters, and expired cauterized tiles globally every ~1 second.
        if (now - lastDecayTime >= 60f) {
            lastDecayTime = now;
            boolean triggerDecayRefresh = (now - lastDecayRefreshTime >= 360f);
            if (triggerDecayRefresh) {
                lastDecayRefreshTime = now;
            }
            for (int t = 0; t < teamStates.length; t++) {
                ColonyState c = teamStates[t];
                if (c == null) continue;
                boolean groundDecayed = decayArray(c.groundThreat);
                decayArray(c.airThreat);
                c.recentGroundLosses = c.recentGroundLosses > 0.05f ? c.recentGroundLosses * 0.94f : 0f;
                c.recentAirLosses = c.recentAirLosses > 0.05f ? c.recentAirLosses * 0.94f : 0f;
                c.recentWaterHits = c.recentWaterHits > 0.05f ? c.recentWaterHits * 0.94f : 0f;
                c.recentThermalHits = c.recentThermalHits > 0.05f ? c.recentThermalHits * 0.94f : 0f;
                c.recentTurretLosses = c.recentTurretLosses > 0.05f ? c.recentTurretLosses * 0.94f : 0f;
                if (triggerDecayRefresh && groundDecayed && NeoplasmSettings.globalDeathAvoidance && RVars.pathfinderCustom != null) {
                    RVars.pathfinderCustom.markThreatDirty(c.team);
                }
            }
            pruneCauterizedTiles(now);
        }

        // Periodic multiplayer sync from host to clients (~every 2.5s).
        if (Vars.net != null && Vars.net.server() && now - lastNetSyncTime >= 150f) {
            lastNetSyncTime = now;
            broadcastNetSync();
        }
    }

    private static void broadcastNetSync() {
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream(512);
            try (DataOutputStream out = new DataOutputStream(baos)) {
                writeSnapshot(out, false);
            }
            Call.clientBinaryPacketUnreliable(NET_PACKET, baos.toByteArray());
        } catch (Throwable err) {
            Log.err("Failed to broadcast neoplasm-sync snapshot", err);
        }
    }

    private static boolean decayArray(float[] arr) {
        if (arr == null) return false;
        boolean changed = false;
        for (int i = 0; i < arr.length; i++) {
            float v = arr[i];
            if (v > 0.03f) {
                // Fortified killzones (>= 3.0) fade slowly (~50s half-life) so follow-up waves remember heavy defenses;
                // minor skirmishes fade quickly (~20s half-life) so temporary raids don't linger.
                arr[i] = v * (v >= 3.0f ? 0.986f : 0.965f);
                changed = true;
            } else if (v != 0f) {
                arr[i] = 0f;
                changed = true;
            }
        }
        return changed;
    }

    public static void triggerAdrenalSurge(Team team, CausticHeart.HeartBuilding origin) {
        ColonyState state = get(team);
        if (state == null) return;
        state.adrenalCharge = 0f;
        state.adrenalTime = ADRENAL_DURATION;
        state.assaultTime = Math.max(state.assaultTime, ASSAULT_DURATION);
        if (origin != null) {
            RFx.adrenalPulse.at(origin.x, origin.y);
        }
        NeoplasmOverlay.notifyEvent(
                team,
                bundleText("alert.neoplasm-adrenal", "Neoplasm Adrenal Surge detected! Heartbeat & brood aggression spiking!"),
                true
        );
    }

    public static void launchAssaultWave(Team team, CausticHeart.HeartBuilding origin) {
        ColonyState state = get(team);
        if (state == null) return;
        state.assaultTime = ASSAULT_DURATION;
        if (origin != null) {
            RFx.sporeHatch.at(origin.x, origin.y, mindustry.graphics.Pal.neoplasm1);
        }
        NeoplasmOverlay.notifyEvent(
                team,
                bundleText("alert.neoplasm-assault", "Neoplasm coordinated assault wave advancing ({0} hostiles)!", Math.max(state.combatUnits, state.rallyThreshold())),
                false
        );
    }

    public static void chargeAdrenal(Team team, float amount) {
        ColonyState state = get(team);
        if (state == null || state.isAdrenalActive()) return;
        state.adrenalCharge = Mathf.clamp(state.adrenalCharge + amount);
    }

    public static void recordWaterHit(Team team, float amount) {
        ColonyState state = get(team);
        if (state == null || amount <= 0f) return;
        state.recentWaterHits = Math.min(25f, state.recentWaterHits + amount);
    }

    public static void recordThermalHit(Team team, float amount) {
        ColonyState state = get(team);
        if (state == null || amount <= 0f) return;
        state.recentThermalHits = Math.min(25f, state.recentThermalHits + amount);
    }

    /** Stage 3+ Heart Death-Throe: charges surviving Hearts into frenzy & broadcasts urgent alert (zero free spawns!). */
    public static void onHeartDeathThroe(Team team, float x, float y) {
        ColonyState state = get(team);
        if (state == null) return;
        chargeAdrenal(team, 0.50f * NeoplasmSettings.difficultyAdrenalMult());
        state.assaultTime = Math.max(state.assaultTime, ASSAULT_DURATION * 0.75f);
        RFx.heartDeathThroe.at(x, y);
        NeoplasmOverlay.notifyEvent(
                team,
                bundleText("alert.neoplasm-heart-throe", "Cardius Heart ruptured! Surviving colony surging in death-throe frenzy!"),
                true
        );
    }

    public static boolean isAdrenalActive(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState state = teamStates[team.id];
        return state != null && state.isAdrenalActive();
    }

    public static boolean isAssaulting(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return true;
        ColonyState state = teamStates[team.id];
        return state == null || state.isAssaultActive();
    }

    public static boolean getRallyPoint(Team team, Vec2 out) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState state = teamStates[team.id];
        if (state == null || state.rallyX < 0f) return false;
        out.set(state.rallyX, state.rallyY);
        return true;
    }

    public static int getEffectiveStrain(Team team) {
        return Mathf.clamp(NeoplasmSettings.strain, STRAIN_ADAPTIVE, STRAIN_PLAGUE);
    }

    public static String getStrainLabel(int strain) {
        switch (strain) {
            case STRAIN_SWARM: return bundleText("setting.neoplasm.strain.swarm", "Mycelial Swarm");
            case STRAIN_CHITIN: return bundleText("setting.neoplasm.strain.chitin", "Armored Chitin");
            case STRAIN_PLAGUE: return bundleText("setting.neoplasm.strain.plague", "Spore Plague");
            default: return bundleText("setting.neoplasm.strain.adaptive", "Adaptive");
        }
    }

    /**
     * 5-axis real-time tactical adaptation solver (honors manual player broodFocus when set).
     * Shifts composition & defensive growth dynamically with fair trade-offs (zero unfair stat inflation).
     */
    public static int getAdaptationMode(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return ADAPT_BALANCED;
        ColonyState state = teamStates[team.id];
        if (state == null) return ADAPT_BALANCED;

        if (state.broodFocus == 1) return ADAPT_SIEGE;
        if (state.broodFocus == 2) return ADAPT_AIR;
        if (state.broodFocus == 3) return ADAPT_ANTI_TURRET;

        if (state.recentThermalHits >= 6.0f && state.recentThermalHits >= state.recentWaterHits) {
            return ADAPT_ANTI_FIRE;
        }
        if (state.recentWaterHits >= 6.0f) {
            return ADAPT_ANTI_WATER;
        }
        if (state.recentTurretLosses >= 4.5f) {
            return ADAPT_ANTI_TURRET;
        }
        if (state.recentGroundLosses >= state.recentAirLosses + 2.5f) {
            return ADAPT_AIR;
        }
        if (state.recentAirLosses >= state.recentGroundLosses + 2.5f) {
            return ADAPT_SIEGE;
        }
        return ADAPT_BALANCED;
    }

    public static String getAdaptationLabel(int adapt) {
        switch (adapt) {
            case ADAPT_AIR: return bundleText("hud.neoplasm.adapt.air", "Air Pivot");
            case ADAPT_SIEGE: return bundleText("hud.neoplasm.adapt.siege", "Ground Siege");
            case ADAPT_ANTI_TURRET: return bundleText("hud.neoplasm.adapt.turret", "Anti-Turret");
            case ADAPT_ANTI_WATER: return bundleText("hud.neoplasm.adapt.water", "Anti-Water");
            case ADAPT_ANTI_FIRE: return bundleText("hud.neoplasm.adapt.fire", "Anti-Fire");
            default: return bundleText("hud.neoplasm.adapt.balanced", "Balanced");
        }
    }

    /**
     * Adaptive brood counter-picking bias:
     * +1 = ground forces taking heavy losses -> favor Air & Anti-Turret pods (Squid, Kalyx, Hydroclast)
     * -1 = air forces shredded by AA -> favor Armored Ground Siege (Mule, Stalker, Renale, Worm)
     *  0 = balanced
     */
    public static int getCounterBias(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 0;
        ColonyState state = teamStates[team.id];
        if (state == null) return 0;
        if (state.broodFocus == 2) return 1;
        if (state.broodFocus == 1) return -1;
        if (state.recentGroundLosses >= state.recentAirLosses + 2.5f) return 1;
        if (state.recentAirLosses >= state.recentGroundLosses + 2.5f) return -1;
        return 0;
    }

    public static int getStage(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 1;
        ColonyState state = teamStates[team.id];
        return state != null ? state.stage : 1;
    }

    private static void stampRadialThreat(float[] grid, float worldX, float worldY, float amount, int radiusCells) {
        if (grid == null || amount <= 0f) return;
        int cx = mindustry.core.World.toTile(worldX) >> CELL_SHIFT;
        int cy = mindustry.core.World.toTile(worldY) >> CELL_SHIFT;
        int r = Mathf.clamp(radiusCells, 2, 8);
        float maxDist = r + 0.5f;

        for (int dy = -r; dy <= r; dy++) {
            int ny = cy + dy;
            if (ny < 0 || ny >= gridH) continue;
            int rowOff = ny * gridW;
            for (int dx = -r; dx <= r; dx++) {
                int nx = cx + dx;
                if (nx < 0 || nx >= gridW) continue;
                float dist = Mathf.len(dx, dy);
                if (dist > maxDist) continue;
                int idx = nx + rowOff;
                if (idx >= 0 && idx < grid.length) {
                    float falloff = 1f - (dist / maxDist);
                    float add = amount * falloff * falloff;
                    if (add > 0.02f) {
                        grid[idx] = Math.min(MAX_THREAT, grid[idx] + add);
                    }
                }
            }
        }
    }

    public static void addGroundThreat(Team team, float worldX, float worldY, float amount) {
        addGroundThreat(team, worldX, worldY, amount, THREAT_RADIUS_CELLS);
    }

    public static void addGroundThreat(Team team, float worldX, float worldY, float amount, int radiusCells) {
        ColonyState state = get(team);
        if (state == null || amount <= 0f) return;
        stampRadialThreat(state.groundThreat, worldX, worldY, amount, radiusCells);
        if (NeoplasmSettings.globalDeathAvoidance && amount >= 1.5f && RVars.pathfinderCustom != null) {
            RVars.pathfinderCustom.markThreatDirty(team);
        }
    }

    public static void addAirThreat(Team team, float worldX, float worldY, float amount) {
        addAirThreat(team, worldX, worldY, amount, THREAT_RADIUS_CELLS);
    }

    public static void addAirThreat(Team team, float worldX, float worldY, float amount, int radiusCells) {
        ColonyState state = get(team);
        if (state == null || amount <= 0f) return;
        stampRadialThreat(state.airThreat, worldX, worldY, amount, radiusCells);
    }

    /**
     * Rhino-safe static dispatch bridge for numeric-arg calls from JS.
     * Mindustry disables Rhino primitive wrapping, converting Float/Integer back to Double before
     * Method.invoke(null, Object[]), which otherwise causes IllegalArgumentException on float/int params.
     */
    public static Object jsInvoke(String op, Object a0, Object a1, Object a2, Object a3, Object a4) {
        if (op == null) return null;
        try {
            if ("addGroundThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number && a3 instanceof Number) {
                float wx = ((Number) a1).floatValue();
                float wy = ((Number) a2).floatValue();
                float amt = ((Number) a3).floatValue();
                if (a4 instanceof Number) {
                    addGroundThreat((Team) a0, wx, wy, amt, ((Number) a4).intValue());
                } else {
                    addGroundThreat((Team) a0, wx, wy, amt);
                }
                return null;
            }
            if ("addAirThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number && a3 instanceof Number) {
                float wx = ((Number) a1).floatValue();
                float wy = ((Number) a2).floatValue();
                float amt = ((Number) a3).floatValue();
                if (a4 instanceof Number) {
                    addAirThreat((Team) a0, wx, wy, amt, ((Number) a4).intValue());
                } else {
                    addAirThreat((Team) a0, wx, wy, amt);
                }
                return null;
            }
            if ("chargeAdrenal".equals(op) && a0 instanceof Team && a1 instanceof Number) {
                chargeAdrenal((Team) a0, ((Number) a1).floatValue());
                return null;
            }
            if ("cauterizeTile".equals(op) && a0 instanceof Number && a1 instanceof Number && a2 instanceof Number) {
                cauterizeTile(((Number) a0).intValue(), ((Number) a1).intValue(), ((Number) a2).floatValue());
                return null;
            }
            if ("getGroundThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number) {
                return getGroundThreat((Team) a0, ((Number) a1).intValue(), ((Number) a2).intValue());
            }
            if ("getAirThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number) {
                return getAirThreat((Team) a0, ((Number) a1).intValue(), ((Number) a2).intValue());
            }
            if ("setRallyPhase".equals(op) && a0 instanceof Team) {
                ColonyState st = get((Team) a0);
                if (st != null) {
                    st.rallyPhase = (a1 != null) ? String.valueOf(a1) : "";
                    if (a2 instanceof Number) st.rallyMustered = Math.max(0, ((Number) a2).intValue());
                    if (a3 instanceof Number) st.rallyTargetSize = Math.max(0, ((Number) a3).intValue());
                }
                return null;
            }
            if ("setIntelAlert".equals(op) && a0 instanceof Team) {
                ColonyState st = get((Team) a0);
                if (st != null) {
                    String s = (a1 != null) ? String.valueOf(a1) : "";
                    st.intelAlertLine = s.length() > 140 ? s.substring(0, 140) : s;
                }
                return null;
            }
            if ("setSanctuary".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number) {
                ColonyState st = get((Team) a0);
                if (st != null) {
                    st.sanctX = ((Number) a1).floatValue();
                    st.sanctY = ((Number) a2).floatValue();
                }
                return null;
            }
            if ("setBreach".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number && a3 instanceof Number) {
                ColonyState st = get((Team) a0);
                if (st != null) {
                    st.breachX = ((Number) a1).floatValue();
                    st.breachY = ((Number) a2).floatValue();
                    st.breachExpire = ((Number) a3).floatValue();
                }
                return null;
            }
        } catch (Throwable ignored) {}
        return null;
    }

    /** Backwards-compatible alias stamping ground threat (used by tests & general callers). */
    public static void addThreat(Team team, float worldX, float worldY, float amount) {
        addGroundThreat(team, worldX, worldY, amount);
    }

    public static float getGroundThreat(Team team, int tileX, int tileY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 0f;
        return sampleGrid(teamStates[team.id] != null ? teamStates[team.id].groundThreat : null, tileX, tileY);
    }

    public static float getAirThreat(Team team, int tileX, int tileY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 0f;
        return sampleGrid(teamStates[team.id] != null ? teamStates[team.id].airThreat : null, tileX, tileY);
    }

    /** Smooth 5-point cross sampler across 2x2 threat cells to prevent jagged boundary steering. */
    public static float sampleGroundThreatSmooth(Team team, float worldX, float worldY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 0f;
        ColonyState state = teamStates[team.id];
        return state != null ? sampleGridSmooth(state.groundThreat, worldX, worldY) : 0f;
    }

    /** Smooth 5-point cross sampler across 2x2 air threat cells for fluid AA dodging. */
    public static float sampleAirThreatSmooth(Team team, float worldX, float worldY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 0f;
        ColonyState state = teamStates[team.id];
        return state != null ? sampleGridSmooth(state.airThreat, worldX, worldY) : 0f;
    }

    public static float getThreat(Team team, int tileX, int tileY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return 0f;
        ColonyState state = teamStates[team.id];
        if (state == null) return 0f;
        return Math.max(sampleGrid(state.groundThreat, tileX, tileY), sampleGrid(state.airThreat, tileX, tileY));
    }

    public static float getThreat(Team team, Tile tile) {
        return tile != null ? getThreat(team, tile.x, tile.y) : 0f;
    }

    public static float getGroundThreat(Team team, Tile tile) {
        return tile != null ? getGroundThreat(team, tile.x, tile.y) : 0f;
    }

    private static float sampleGrid(float[] grid, int tileX, int tileY) {
        if (grid == null) return 0f;
        int cx = tileX >> CELL_SHIFT;
        int cy = tileY >> CELL_SHIFT;
        int w = gridW, h = gridH;
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) return 0f;
        int idx = cx + cy * w;
        return (idx >= 0 && idx < grid.length) ? grid[idx] : 0f;
    }

    private static float sampleGridSmooth(float[] grid, float worldX, float worldY) {
        if (grid == null || Vars.world == null) return 0f;
        int maxTX = Math.max(0, Vars.world.width() - 1);
        int maxTY = Math.max(0, Vars.world.height() - 1);
        int tx = Mathf.clamp((int) (worldX / Vars.tilesize), 0, maxTX);
        int ty = Mathf.clamp((int) (worldY / Vars.tilesize), 0, maxTY);
        float c = sampleGrid(grid, tx, ty);
        float n = sampleGrid(grid, tx, Math.min(maxTY, ty + 2));
        float s = sampleGrid(grid, tx, Math.max(0, ty - 2));
        float e = sampleGrid(grid, Math.min(maxTX, tx + 2), ty);
        float w = sampleGrid(grid, Math.max(0, tx - 2), ty);
        return c * 0.48f + (n + s + e + w) * 0.13f;
    }

    /**
     * Thread-safe O(1) nonlinear flowfield cost fed directly into PathfinderCustom.updateFrontier()
     * so units take light detours around minor skirmishes while decisively rerouting around heavy killzones.
     */
    public static int getGlobalFlowPenalty(int teamId, int tileX, int tileY, boolean isCord) {
        int penalty = 0;

        if (isCord && NeoplasmSettings.elementalCounterplay) {
            byte[] cells = cauterizedCells;
            int w = gridW, h = gridH;
            int cx = tileX >> CELL_SHIFT;
            int cy = tileY >> CELL_SHIFT;
            if (cells != null && cx >= 0 && cy >= 0 && cx < w && cy < h) {
                int idx = cx + cy * w;
                if (idx >= 0 && idx < cells.length && cells[idx] > 0) {
                    penalty += 28;
                }
            }
        }

        if (NeoplasmSettings.globalDeathAvoidance && teamId >= 0 && teamId < teamStates.length) {
            ColonyState state = teamStates[teamId];
            if (state != null && state.groundThreat != null) {
                float t = sampleGrid(state.groundThreat, tileX, tileY);
                if (t > 0.15f) {
                    if (t <= 2.5f) {
                        penalty += Math.round(t * (isCord ? 5f : 7f));
                    } else {
                        float base = 2.5f * (isCord ? 5f : 7f);
                        float extra = (t - 2.5f) * (isCord ? 12f : 24f);
                        penalty += Math.min(isCord ? 95 : 210, Math.round(base + extra));
                    }
                }
            }
        }
        return penalty;
    }

    /** Marks a single tile as thermally cauterized (blocks cord regrowth until duration expires). */
    public static void cauterizeTile(int tileX, int tileY, float durationTicks) {
        if (!NeoplasmSettings.elementalCounterplay || durationTicks <= 0f) return;
        if (Vars.world != null && (tileX < 0 || tileY < 0 || tileX >= Vars.world.width() || tileY >= Vars.world.height())) {
            return;
        }
        ensureGridDimensions();
        if (cauterizedTiles.size >= MAX_CAUTERIZED) {
            pruneCauterizedTiles(Time.time);
            if (cauterizedTiles.size >= MAX_CAUTERIZED) return;
        }
        int packed = Point2.pack(tileX, tileY);
        float expiry = Time.time + durationTicks;
        float existing = cauterizedTiles.get(packed, 0f);
        if (expiry > existing) {
            cauterizedTiles.put(packed, expiry);
            int cx = tileX >> CELL_SHIFT;
            int cy = tileY >> CELL_SHIFT;
            byte[] cells = cauterizedCells;
            if (cells != null && cx >= 0 && cy >= 0 && cx < gridW && cy < gridH) {
                int idx = cx + cy * gridW;
                if (idx >= 0 && idx < cells.length && cells[idx] < 120) {
                    cells[idx]++;
                }
            }
        }
    }

    public static void cauterizeRadius(int centerX, int centerY, int radius, float durationTicks) {
        if (!NeoplasmSettings.elementalCounterplay) return;
        for (int dy = -radius; dy <= radius; dy++) {
            for (int dx = -radius; dx <= radius; dx++) {
                cauterizeTile(centerX + dx, centerY + dy, durationTicks);
            }
        }
    }

    public static boolean isCauterized(Tile tile) {
        if (tile == null) return false;
        return isCauterized(tile.x, tile.y);
    }

    public static boolean isCauterized(int tileX, int tileY) {
        if (!NeoplasmSettings.elementalCounterplay || cauterizedTiles.size == 0) return false;
        float exp = cauterizedTiles.get(Point2.pack(tileX, tileY), 0f);
        return exp > Time.time;
    }

    private static void pruneCauterizedTiles(float now) {
        if (cauterizedTiles.size == 0) return;
        IntSeq expired = null;
        var keys = cauterizedTiles.keys();
        while (keys.hasNext) {
            int k = keys.next();
            if (cauterizedTiles.get(k, 0f) <= now) {
                if (expired == null) expired = new IntSeq();
                expired.add(k);
            }
        }
        if (expired != null) {
            for (int i = 0; i < expired.size; i++) {
                cauterizedTiles.remove(expired.get(i), 0f);
            }
            rebuildCauterizedCells();
        }
    }

    private static void rebuildCauterizedCells() {
        byte[] cells = cauterizedCells;
        int w = gridW, h = gridH;
        if (cells == null || cells.length != Math.max(1, w * h)) {
            cells = new byte[Math.max(1, w * h)];
            cauterizedCells = cells;
        } else {
            Arrays.fill(cells, (byte) 0);
        }
        if (cauterizedTiles.size == 0) return;
        float now = Time.time;
        var entries = cauterizedTiles.entries();
        while (entries.hasNext) {
            var e = entries.next();
            if (e.value <= now) continue;
            int cx = Point2.x(e.key) >> CELL_SHIFT;
            int cy = Point2.y(e.key) >> CELL_SHIFT;
            if (cx >= 0 && cy >= 0 && cx < w && cy < h) {
                int idx = cx + cy * w;
                if (idx >= 0 && idx < cells.length && cells[idx] < 120) {
                    cells[idx]++;
                }
            }
        }
    }

    public static void recordHealHint(Team team, Tile tile) {
        ColonyState state = get(team);
        if (state == null || tile == null) return;
        if (state.healHints.size >= MAX_HEAL_HINTS) {
            state.healHints.clear();
        }
        state.healHints.put(Point2.pack(tile.x, tile.y), Time.time + HEAL_HINT_TTL);
    }

    public static boolean isHealHint(Team team, Tile tile) {
        if (team == null || tile == null || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState state = teamStates[team.id];
        if (state == null || state.healHints.size == 0) return false;
        float exp = state.healHints.get(Point2.pack(tile.x, tile.y), 0f);
        return exp > Time.time;
    }

    public static void clearHealHint(Team team, Tile tile) {
        if (team == null || tile == null || team.id < 0 || team.id >= teamStates.length) return;
        ColonyState state = teamStates[team.id];
        if (state != null) state.healHints.remove(Point2.pack(tile.x, tile.y), 0f);
    }

    /** Writes full colony intelligence (threat grids, stage, adrenal, assault, HUD lines, heal hints, cauterized tiles, and JS save blob). */
    public static void writeSnapshot(DataOutput out) throws IOException {
        writeSnapshot(out, true);
    }

    public static void writeSnapshot(DataOutput out, boolean includeJsBlob) throws IOException {
        float now = Time.time;
        out.writeInt(SNAPSHOT_VERSION);
        out.writeInt(gridW);
        out.writeInt(gridH);

        int activeTeams = 0;
        for (int i = 0; i < teamStates.length; i++) {
            ColonyState s = teamStates[i];
            if (s != null && (s.totalOrgans > 0 || s.hearts > 0 || s.stage > 1 || hasAnyThreat(s))) {
                activeTeams++;
            }
        }
        out.writeInt(activeTeams);

        for (int i = 0; i < teamStates.length; i++) {
            ColonyState s = teamStates[i];
            if (s == null || (s.totalOrgans <= 0 && s.hearts <= 0 && s.stage <= 1 && !hasAnyThreat(s))) continue;

            out.writeByte(s.team.id);
            out.writeByte(s.stage);
            out.writeFloat(s.adrenalCharge);
            out.writeFloat(s.adrenalTime);
            out.writeFloat(s.assaultTime);
            out.writeFloat(s.recentGroundLosses);
            out.writeFloat(s.recentAirLosses);
            out.writeFloat(s.rallyX);
            out.writeFloat(s.rallyY);
            out.writeByte(s.lastAnnouncedStage);
            out.writeByte(s.lastAnnouncedBias);
            // v2 multi-axis adaptation telemetry & Play-As-Neoplasm hivemind directives
            out.writeFloat(s.recentWaterHits);
            out.writeFloat(s.recentThermalHits);
            out.writeFloat(s.recentTurretLosses);
            out.writeBoolean(s.autoExpand);
            out.writeByte(s.waveDirective);
            out.writeByte(s.broodFocus);
            out.writeBoolean(s.customRally);
            out.writeByte(s.lastAnnouncedAdapt);
            // v3 Live 6-Axis Evolution HUD bridge lines
            writeBoundedString(out, s.evoSummaryLine, 256);
            writeBoundedString(out, s.evoTiersLine, 256);
            // v4 Live Rally phase & Rift/Trojan/Antigen HUD alert line
            writeBoundedString(out, s.rallyPhase, 32);
            out.writeShort(Math.max(0, Math.min(32767, s.rallyMustered)));
            out.writeShort(Math.max(0, Math.min(32767, s.rallyTargetSize)));
            writeBoundedString(out, s.intelAlertLine, 256);

            writeSparseGrid(out, s.groundThreat);
            writeSparseGrid(out, s.airThreat);

            int hintCount = 0;
            var hk = s.healHints.entries();
            while (hk.hasNext) {
                if (hk.next().value > now) hintCount++;
            }
            out.writeInt(hintCount);
            if (hintCount > 0) {
                var he = s.healHints.entries();
                while (he.hasNext) {
                    var entry = he.next();
                    float rem = entry.value - now;
                    if (rem > 0f) {
                        out.writeInt(entry.key);
                        out.writeFloat(rem);
                    }
                }
            }
        }

        // Write active cauterized tiles as relative remaining ticks.
        int cautCount = 0;
        var ck = cauterizedTiles.entries();
        while (ck.hasNext) {
            if (ck.next().value > now) cautCount++;
        }
        out.writeInt(cautCount);
        if (cautCount > 0) {
            var ce = cauterizedTiles.entries();
            while (ce.hasNext) {
                var entry = ce.next();
                float rem = entry.value - now;
                if (rem > 0f) {
                    out.writeInt(entry.key);
                    out.writeFloat(rem);
                }
            }
        }

        // v3 JS runtime state persistence blob (included in save files / join snapshots, omitted from 2.5s sync packets)
        if (includeJsBlob) {
            if (jsPreSaveHook != null) {
                try { jsPreSaveHook.run(); } catch (Throwable ignored) {}
            }
            String blob = jsSaveBlob;
            if (blob != null && !blob.isEmpty()) {
                byte[] bytes = blob.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                if (bytes.length > 0 && bytes.length <= MAX_JS_BLOB_BYTES) {
                    out.writeInt(bytes.length);
                    out.write(bytes);
                } else {
                    out.writeInt(0);
                }
            } else {
                out.writeInt(0);
            }
        } else {
            out.writeInt(0);
        }
    }

    private static void writeBoundedString(DataOutput out, String s, int maxBytes) throws IOException {
        if (s == null || s.isEmpty()) {
            out.writeShort(0);
            return;
        }
        byte[] bytes = s.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        int len = Math.min(maxBytes, bytes.length);
        out.writeShort(len);
        if (len > 0) out.write(bytes, 0, len);
    }

    private static String readBoundedString(DataInput in, int maxBytes) throws IOException {
        int len = in.readUnsignedShort();
        if (len <= 0) return "";
        if (len > maxBytes) {
            skipBytesFully(in, len);
            return "";
        }
        byte[] buf = new byte[len];
        in.readFully(buf);
        return new String(buf, java.nio.charset.StandardCharsets.UTF_8);
    }

    private static void skipBytesFully(DataInput in, int len) throws IOException {
        byte[] skipBuf = new byte[Math.min(len, 4096)];
        int rem = len;
        while (rem > 0) {
            int chunk = Math.min(rem, skipBuf.length);
            in.readFully(skipBuf, 0, chunk);
            rem -= chunk;
        }
    }

    private static void writeSparseGrid(DataOutput out, float[] grid) throws IOException {
        if (grid == null) {
            out.writeInt(0);
            return;
        }
        int count = 0;
        for (int i = 0; i < grid.length; i++) {
            if (grid[i] > 0.05f) count++;
        }
        out.writeInt(count);
        for (int i = 0; i < grid.length; i++) {
            if (grid[i] > 0.05f) {
                out.writeInt(i);
                out.writeFloat(grid[i]);
            }
        }
    }

    /** Restores colony intelligence from a SaveVersion CustomChunk or multiplayer sync packet. */
    public static void readSnapshot(DataInput in) throws IOException {
        int version = in.readInt();
        if (version < 1 || version > SNAPSHOT_VERSION) return;

        int savedW = Math.max(1, in.readInt());
        int savedH = Math.max(1, in.readInt());
        gridW = savedW;
        gridH = savedH;
        int gridSize = Math.max(1, gridW * gridH);
        float now = Time.time;

        for (int i = 0; i < teamStates.length; i++) {
            teamStates[i] = null;
        }
        cauterizedTiles.clear();

        int activeTeams = Math.max(0, Math.min(256, in.readInt()));
        for (int t = 0; t < activeTeams; t++) {
            int teamId = in.readByte() & 0xFF;
            Team team = Team.get(teamId);
            ColonyState s = new ColonyState(team);
            s.stage = Mathf.clamp(in.readByte(), 1, 4);
            s.adrenalCharge = Mathf.clamp(in.readFloat());
            s.adrenalTime = Math.max(0f, in.readFloat());
            s.assaultTime = Math.max(0f, in.readFloat());
            s.recentGroundLosses = Math.max(0f, in.readFloat());
            s.recentAirLosses = Math.max(0f, in.readFloat());
            s.rallyX = in.readFloat();
            s.rallyY = in.readFloat();
            s.lastAnnouncedStage = Mathf.clamp(in.readByte(), 1, 4);
            s.lastAnnouncedBias = Mathf.clamp(in.readByte(), -1, 1);
            if (version >= 2) {
                s.recentWaterHits = Math.max(0f, in.readFloat());
                s.recentThermalHits = Math.max(0f, in.readFloat());
                s.recentTurretLosses = Math.max(0f, in.readFloat());
                s.autoExpand = in.readBoolean();
                s.waveDirective = Mathf.clamp(in.readByte(), 0, 2);
                s.broodFocus = Mathf.clamp(in.readByte(), 0, 3);
                s.customRally = in.readBoolean();
                s.lastAnnouncedAdapt = Mathf.clamp(in.readByte(), 0, 5);
            }
            if (version >= 3) {
                s.evoSummaryLine = readBoundedString(in, 256);
                s.evoTiersLine = readBoundedString(in, 256);
            }
            if (version >= 4) {
                s.rallyPhase = readBoundedString(in, 32);
                s.rallyMustered = in.readUnsignedShort();
                s.rallyTargetSize = in.readUnsignedShort();
                s.intelAlertLine = readBoundedString(in, 256);
            }

            s.groundThreat = new float[gridSize];
            s.airThreat = new float[gridSize];
            readSparseGrid(in, s.groundThreat);
            readSparseGrid(in, s.airThreat);

            int hintCount = Math.max(0, Math.min(MAX_HEAL_HINTS * 2, in.readInt()));
            for (int h = 0; h < hintCount; h++) {
                int packed = in.readInt();
                float rem = in.readFloat();
                if (rem > 0f) {
                    s.healHints.put(packed, now + rem);
                }
            }
            teamStates[teamId] = s;
            if (Vars.world != null && s.team.data() != null && s.team.data().buildings != null && s.team.data().buildings.size > 0) {
                s.syncFromTeam();
            }
        }

        int cautCount = Math.max(0, Math.min(MAX_CAUTERIZED * 2, in.readInt()));
        for (int c = 0; c < cautCount; c++) {
            int packed = in.readInt();
            float rem = in.readFloat();
            if (rem > 0f) {
                cauterizedTiles.put(packed, now + rem);
            }
        }
        rebuildCauterizedCells();
        lastDecayTime = now;

        if (version >= 3) {
            int blobLen = in.readInt();
            if (blobLen > 0 && blobLen <= MAX_JS_BLOB_BYTES) {
                byte[] buf = new byte[blobLen];
                in.readFully(buf);
                pendingJsLoadBlob = new String(buf, java.nio.charset.StandardCharsets.UTF_8);
                chunkLoadedThisWorld = true;
            } else if (blobLen > MAX_JS_BLOB_BYTES) {
                skipBytesFully(in, blobLen);
            }
        }
    }

    private static void readSparseGrid(DataInput in, float[] grid) throws IOException {
        int count = Math.max(0, in.readInt());
        for (int i = 0; i < count; i++) {
            int idx = in.readInt();
            float val = in.readFloat();
            if (idx >= 0 && idx < grid.length && val > 0f) {
                grid[idx] = Math.min(MAX_THREAT, val);
            }
        }
    }

    /** Dynamic organic population budget scaling smoothly with colony infrastructure and user settings. */
    public static boolean canSpawnUnit(Team team, UnitType type) {
        if (team == null || type == null || type.isBanned()) return false;

        ColonyState state = get(team);
        if (state == null) return Units.canCreate(team, type);

        // If the team has no Cardius Hearts, defer to vanilla Mindustry cap rules.
        if (state.hearts <= 0 && type.useUnitCap && !Units.canCreate(team, type)) {
            return false;
        }

        int existing = team.data().countType(type);
        if (type == RUnitTypes.blob) {
            return existing < 2 + state.hearts;
        }
        if (type == RUnitTypes.matte) {
            return existing < Math.max(1, (state.hearts + 1) / 2);
        }
        if (type == RUnitTypes.pallium) {
            return state.stage >= 3 && existing < Math.max(1, state.hearts / 2);
        }
        if (type == RUnitTypes.behemoth) {
            return state.stage >= 3 && existing < Math.max(1, state.hearts / 2);
        }
        if (type == RUnitTypes.leech) {
            return state.stage >= 2 && existing < 2 + state.hearts;
        }
        if (type == RUnitTypes.lancer) {
            return state.stage >= 2 && existing < 3 + state.hearts * 2;
        }
        if (type == RUnitTypes.hydroBomber) {
            return existing < 2 + state.hearts;
        }

        // General combat brood budget scaled by Hearts, Brood Pods, and user setting.
        return team.data().unitCount < state.unitBudget();
    }
}
