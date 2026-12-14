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
    private static final int SNAPSHOT_VERSION = 3;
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

    /** Earned 3-tier biological mutation tree (mutually exclusive fair trade-offs per tier). */
    public static final int MUT_NONE = 0;
    // Tier 1 (Stage 2+):
    public static final int MUT_HYDROPHOBIC = 1; // Hydrophobic Bark (-40% water penalty, -12% cord spread)
    public static final int MUT_VASCULAR = 2;    // Vascular Overdrive (+18% ore tempo, +15% cord damage taken)
    // Tier 2 (Stage 3+):
    public static final int MUT_SPORE_BURST = 1; // Volatile Spores (fallen ground troops pop acid splash, +10% incubation time)
    public static final int MUT_SYMBIOSIS = 2;   // Chitin Symbiosis (+35% Synapse mend & +2 relay hops, +15% thermal burn dmg)
    // Tier 3 (Stage 4+):
    public static final int MUT_DEEP_ROOTS = 1;  // Deep-Root Mycelium (faster firebreak recovery + shallow liquid bridging, +2 rally cap)
    public static final int MUT_BROODLINK = 2;   // Apex Broodlink (-2 rally cap + synced apex waves, +8% idle Heart interval)

    private static boolean initialized = false;
    private static volatile int gridW = 1, gridH = 1;
    /** Direct O(1), thread-safe team-ID indexed lookup (safe for background PathfinderCustom thread). */
    private static final ColonyState[] teamStates = new ColonyState[256];
    /** Packed tile pos -> expiry Time.time for tiles cauterized by fire/slag (blocks cord regrowth). */
    private static final IntFloatMap cauterizedTiles = new IntFloatMap();
    /** Lock-free per-cell cauterization counts for background PathfinderCustom thread. */
    private static volatile byte[] cauterizedCells = new byte[1];
    private static float lastDecayTime = 0f;
    private static float lastNetSyncTime = -999f;
    private static volatile boolean chunkLoadedThisWorld = false;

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
        public int cysts;
        public int maws;
        public int sovereigns;
        public int cords;
        public int totalOrgans;
        public int combatUnits;

        public int stage = 1;
        public float adrenalCharge = 0f;
        public float adrenalTime = 0f;
        public float assaultTime = 0f;
        /** Colony-wide slowdown debuff (ticks) inflicted when a Hive Sovereign collapses. */
        public float vascularShockTime = 0f;
        public float lastSyncTime = -999f;

        /** Independent per-team Bio-Strain (-1 = inherit global NeoplasmSettings.strain, 0..3 = dedicated strain). */
        public int strain = -1;
        /** Earned 3-tier Mutation Tree selections (0 = none, 1 = Option A, 2 = Option B). */
        public int mut1 = MUT_NONE;
        public int mut2 = MUT_NONE;
        public int mut3 = MUT_NONE;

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
            hearts = drills = crafters = spawners = turrets = synapses = carapaces = cysts = maws = sovereigns = cords = totalOrgans = combatUnits = 0;
            stage = 1;
            lastAnnouncedStage = 1;
            lastAnnouncedBias = 0;
            lastAnnouncedAdapt = 0;
            adrenalCharge = 0f;
            adrenalTime = 0f;
            assaultTime = 0f;
            vascularShockTime = 0f;
            strain = -1;
            mut1 = mut2 = mut3 = MUT_NONE;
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
            return adrenalTime > 0f && vascularShockTime <= 0f;
        }

        public boolean isAssaultActive() {
            if (waveDirective == 2) return true;
            if (waveDirective == 1) return isAdrenalActive();
            return !NeoplasmSettings.coordinatedAssaults || isAdrenalActive() || assaultTime > 0f;
        }

        public int rallyThreshold() {
            int base = Math.max(4, 3 + stage * 2);
            if (mut3 == MUT_DEEP_ROOTS) base += 2;
            else if (mut3 == MUT_BROODLINK) base = Math.max(3, base - 2);
            return base;
        }

        public int unitBudget() {
            int base = Mathf.clamp(6 + hearts * 8 + spawners * 2, 10, 56);
            return Mathf.clamp(Math.round(base * NeoplasmSettings.unitBudgetScale * NeoplasmSettings.difficultyBudgetMult()), 8, 120);
        }

        public void syncFromTeam() {
            if (team == null || team.data() == null || team.data().buildings == null) return;
            int h = 0, d = 0, cr = 0, sp = 0, tu = 0, sy = 0, ca = 0, cy = 0, mw = 0, sv = 0, co = 0, all = 0;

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

            var blds = team.data().buildings;
            for (int i = 0; i < blds.size; i++) {
                Building b = blds.get(i);
                if (b == null || !b.isValid()) continue;
                if (b instanceof NeoplasmBlock.NeoplasmBuilding) {
                    all++;
                    if (b instanceof CausticSovereign.SovereignBuilding) {
                        h++;
                        sv++;
                        if (fallbackHeartX < 0f) {
                            fallbackHeartX = b.x;
                            fallbackHeartY = b.y;
                        }
                    } else if (b instanceof CausticHeart.HeartBuilding) {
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
                    } else if (b instanceof CausticCarapace.CausticCarapaceBuild) {
                        ca++;
                    } else if (b instanceof CausticCyst.CausticCystBuild) {
                        cy++;
                    } else if (b instanceof CausticMaw.CausticMawBuild) {
                        mw++;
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
            cysts = cy;
            maws = mw;
            sovereigns = sv;
            cords = co;
            totalOrgans = all;

            // Count living combat troops (excluding Vesicles, Mattes, and Pore Missiles) for wave coordination.
            int combat = 0;
            for (Unit u : Groups.unit) {
                if (u != null && u.isValid() && u.team == team
                        && u.type != RUnitTypes.blob
                        && u.type != RUnitTypes.matte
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

            // Organic colony maturation stages 1 -> 4 (smooth early -> mid -> late progression)
            int newStage = 1;
            if ((hearts >= 2 && totalOrgans >= 65) || (drills >= 2 && spawners >= 2 && totalOrgans >= 75)) newStage = 2;
            if ((hearts >= 2 && crafters >= 1 && spawners >= 5 && drills >= 5 && totalOrgans >= 180)
                    || (hearts >= 3 && spawners >= 6 && totalOrgans >= 200)) newStage = 3;
            if ((hearts >= 3 && crafters >= 2 && spawners >= 9 && drills >= 8 && totalOrgans >= 340)
                    || (hearts >= 4 && spawners >= 10 && totalOrgans >= 400)) newStage = 4;
            stage = Math.max(stage, newStage);
            if (hearts == 0) stage = 1;

            if (stage > lastAnnouncedStage && hearts > 0) {
                lastAnnouncedStage = stage;
                NeoplasmOverlay.notifyEvent(
                        team,
                        bundleText("alert.neoplasm-stage", "Neoplasm Colony evolved to Stage {0}!", stage),
                        true
                );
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
                return false;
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
            // Notify nearby enemy Digestive Maws so battlefields feed organic scrap reclamation!
            notifyNearbyMaws(u.team, u.x, u.y);

            if (isNeoplasmTeam(u.team)) {
                ColonyState state = get(u.team);
                float weight = (u.type == RUnitTypes.pallium || u.type == RUnitTypes.behemoth)
                        ? 4.8f
                        : (u.type == RUnitTypes.mule ? 3.2f : 2.4f);
                if (u.isFlying()) {
                    addAirThreat(u.team, u.x, u.y, weight);
                    if (state != null) state.recentAirLosses = Math.min(30f, state.recentAirLosses + (u.type == RUnitTypes.pallium ? 2.5f : 1f));
                } else {
                    addGroundThreat(u.team, u.x, u.y, weight);
                    if (state != null && u.type != RUnitTypes.blob) {
                        float loss = u.type == RUnitTypes.behemoth ? 2.5f : (u.type == RUnitTypes.mule ? 1.8f : 1f);
                        state.recentGroundLosses = Math.min(30f, state.recentGroundLosses + loss);
                    }
                    // Stage 3 Tier-2 Mutation: Volatile Spores pops a corrosive puddle + acid splash on ground troop death!
                    if (!Vars.net.client() && u.type != RUnitTypes.blob && u.type != RUnitTypes.matte
                            && hasMutation(u.team, 2, MUT_SPORE_BURST)) {
                        float rad = 28f;
                        float r2 = rad * rad;
                        Groups.unit.each(other -> {
                            if (other != null && other.isValid() && other.team != u.team && other.dst2(u.x, u.y) <= r2) {
                                other.damage(22f);
                                other.apply(mindustry.content.StatusEffects.corroded, 140f);
                            }
                        });
                        Tile pt = Vars.world != null ? Vars.world.tileWorld(u.x, u.y) : null;
                        if (pt != null) mindustry.entities.Puddles.deposit(pt, mindustry.content.Liquids.neoplasm, 14f);
                        RFx.blightBurst.at(u.x, u.y);
                    }
                }
                if (state != null && u.type != RUnitTypes.blob
                        && Units.findEnemyTile(u.team, u.x, u.y, 140f,
                        b -> b.isValid() && b instanceof mindustry.world.blocks.defense.turrets.Turret.TurretBuild) != null) {
                    state.recentTurretLosses = Math.min(25f, state.recentTurretLosses + 1.35f);
                }
                chargeAdrenal(u.team, 0.045f * NeoplasmSettings.difficultyAdrenalMult());
            }
        });

        Events.on(EventType.BlockDestroyEvent.class, e -> {
            Tile tile = e.tile;
            if (tile == null || tile.build == null) return;
            notifyNearbyMaws(tile.build.team, tile.worldx(), tile.worldy());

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

    /** Notifies Digestive Maws belonging to any hostile Neoplasm colony within 96px of a fallen unit/block. */
    public static void notifyNearbyMaws(Team deadTeam, float worldX, float worldY) {
        if (Vars.net.client() || deadTeam == null) return;
        for (int i = 0; i < teamStates.length; i++) {
            ColonyState s = teamStates[i];
            if (s == null || s.maws <= 0 || s.team == deadTeam) continue;
            var blds = s.team.data().buildings;
            if (blds == null) continue;
            for (int k = 0; k < blds.size; k++) {
                Building b = blds.get(k);
                if (b instanceof CausticMaw.CausticMawBuild maw && maw.within(worldX, worldY, 96f)) {
                    maw.onNearbyEnemyDestroyed(worldX, worldY);
                    break;
                }
            }
        }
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
        lastNetSyncTime = -999f;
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
                if (state.vascularShockTime > 0f) {
                    state.vascularShockTime = Math.max(0f, state.vascularShockTime - dt);
                }
                if (state.adrenalTime > 0f) {
                    state.adrenalTime = Math.max(0f, state.adrenalTime - dt);
                } else if (state.vascularShockTime <= 0f) {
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

                // AI-controlled colonies automatically select counter-mutations as they mature;
                // human Play-As-Neoplasm teams pick their own mutations on any Cardius Heart!
                autoEvolveMutations(state);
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
            for (int t = 0; t < teamStates.length; t++) {
                ColonyState c = teamStates[t];
                if (c == null) continue;
                decayArray(c.groundThreat);
                decayArray(c.airThreat);
                c.recentGroundLosses = c.recentGroundLosses > 0.05f ? c.recentGroundLosses * 0.94f : 0f;
                c.recentAirLosses = c.recentAirLosses > 0.05f ? c.recentAirLosses * 0.94f : 0f;
                c.recentWaterHits = c.recentWaterHits > 0.05f ? c.recentWaterHits * 0.94f : 0f;
                c.recentThermalHits = c.recentThermalHits > 0.05f ? c.recentThermalHits * 0.94f : 0f;
                c.recentTurretLosses = c.recentTurretLosses > 0.05f ? c.recentTurretLosses * 0.94f : 0f;
            }
            pruneCauterizedTiles(now);
        }

        // Periodic multiplayer sync from host to clients (~every 2.5s).
        if (Vars.net != null && Vars.net.server() && now - lastNetSyncTime >= 150f) {
            lastNetSyncTime = now;
            broadcastNetSync();
        }
    }

    private static boolean isHumanControlledTeam(Team team) {
        if (team == null) return false;
        if (Vars.player != null && Vars.player.team() == team) return true;
        return Vars.state != null && Vars.state.rules != null && Vars.state.rules.defaultTeam == team;
    }

    /** Intelligently selects balanced Stage 2/3/4 mutations for AI colonies based on live combat pressure. */
    public static void autoEvolveMutations(ColonyState state) {
        if (state == null || state.hearts <= 0 || isHumanControlledTeam(state.team)) return;
        if (state.stage >= 2 && state.mut1 == MUT_NONE) {
            int pick = state.recentWaterHits >= 4.0f ? MUT_HYDROPHOBIC : MUT_VASCULAR;
            setMutation(state.team, 1, pick);
        }
        if (state.stage >= 3 && state.mut2 == MUT_NONE) {
            int pick = (state.recentTurretLosses >= 3.0f || state.recentGroundLosses >= 4.0f) ? MUT_SPORE_BURST : MUT_SYMBIOSIS;
            setMutation(state.team, 2, pick);
        }
        if (state.stage >= 4 && state.mut3 == MUT_NONE) {
            int pick = state.recentThermalHits >= 4.0f ? MUT_DEEP_ROOTS : MUT_BROODLINK;
            setMutation(state.team, 3, pick);
        }
    }

    private static void broadcastNetSync() {
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream(512);
            try (DataOutputStream out = new DataOutputStream(baos)) {
                writeSnapshot(out);
            }
            Call.clientBinaryPacketUnreliable(NET_PACKET, baos.toByteArray());
        } catch (Throwable err) {
            Log.err("Failed to broadcast neoplasm-sync snapshot", err);
        }
    }

    private static void decayArray(float[] arr) {
        if (arr == null) return;
        for (int i = 0; i < arr.length; i++) {
            if (arr[i] > 0.03f) arr[i] *= 0.96f;
            else arr[i] = 0f;
        }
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
        if (state == null || state.isAdrenalActive() || state.vascularShockTime > 0f) return;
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

    /** Stage 4 Hive Sovereign collapse: wipes adrenal frenzy & shocks the entire colony for 12s! */
    public static void onSovereignCollapse(Team team, float x, float y) {
        ColonyState state = get(team);
        if (state == null) return;
        state.adrenalTime = 0f;
        state.adrenalCharge = 0f;
        state.vascularShockTime = 60f * 12f;
        RFx.sovereignCollapse.at(x, y);
        NeoplasmOverlay.notifyEvent(
                team,
                bundleText("alert.neoplasm-sovereign-collapse", "Hive Sovereign slain! Colony thrown into 12s Vascular Shock!"),
                true
        );
    }

    public static boolean isVascularShocked(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState state = teamStates[team.id];
        return state != null && state.vascularShockTime > 0f;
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

    public static void setTeamStrain(Team team, int strain) {
        ColonyState state = get(team);
        if (state == null) return;
        state.strain = strain < 0 ? -1 : Mathf.clamp(strain, STRAIN_ADAPTIVE, STRAIN_PLAGUE);
    }

    public static int getEffectiveStrain(Team team) {
        if (team != null && team.id >= 0 && team.id < teamStates.length) {
            ColonyState s = teamStates[team.id];
            if (s != null && s.strain >= STRAIN_ADAPTIVE && s.strain <= STRAIN_PLAGUE) {
                return s.strain;
            }
            // In multi-colony Bio-Wars, automatically give non-primary rival Neoplasm colonies a distinct strain!
            if (s != null && team != Team.neoplastic) {
                int base = Mathf.clamp(NeoplasmSettings.strain, STRAIN_ADAPTIVE, STRAIN_PLAGUE);
                int rival = 1 + Math.abs(team.id % 3);
                return rival == base ? ((rival % 3) + 1) : rival;
            }
        }
        return Mathf.clamp(NeoplasmSettings.strain, STRAIN_ADAPTIVE, STRAIN_PLAGUE);
    }

    public static boolean hasMutation(Team team, int tier, int code) {
        if (team == null || code == MUT_NONE || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState s = teamStates[team.id];
        if (s == null) return false;
        if (tier == 1) return s.mut1 == code;
        if (tier == 2) return s.mut2 == code;
        if (tier == 3) return s.mut3 == code;
        return false;
    }

    public static void setMutation(Team team, int tier, int code) {
        ColonyState s = get(team);
        if (s == null) return;
        int clamped = Mathf.clamp(code, 0, 2);
        int prev = tier == 1 ? s.mut1 : (tier == 2 ? s.mut2 : s.mut3);
        if (tier == 1) s.mut1 = clamped;
        else if (tier == 2) s.mut2 = clamped;
        else if (tier == 3) s.mut3 = clamped;

        if (clamped != MUT_NONE && clamped != prev && s.hearts > 0) {
            NeoplasmOverlay.notifyEvent(
                    team,
                    bundleText("alert.neoplasm-mutation", "Neoplasm evolved mutation: {0}!", getMutationLabel(tier, clamped)),
                    false
            );
        }
    }

    public static String getMutationLabel(int tier, int code) {
        if (code == MUT_NONE) return bundleText("mut.neoplasm.none", "None");
        if (tier == 1) {
            return code == MUT_HYDROPHOBIC
                    ? bundleText("mut.neoplasm.hydrophobic", "Hydrophobic Bark")
                    : bundleText("mut.neoplasm.vascular", "Vascular Overdrive");
        }
        if (tier == 2) {
            return code == MUT_SPORE_BURST
                    ? bundleText("mut.neoplasm.sporeburst", "Volatile Spores")
                    : bundleText("mut.neoplasm.symbiosis", "Chitin Symbiosis");
        }
        return code == MUT_DEEP_ROOTS
                ? bundleText("mut.neoplasm.deeproots", "Deep-Root Mycelium")
                : bundleText("mut.neoplasm.broodlink", "Apex Broodlink");
    }

    public static String getMutationShortCode(ColonyState s) {
        if (s == null) return "---";
        char c1 = s.mut1 == MUT_HYDROPHOBIC ? 'H' : (s.mut1 == MUT_VASCULAR ? 'V' : '-');
        char c2 = s.mut2 == MUT_SPORE_BURST ? 'S' : (s.mut2 == MUT_SYMBIOSIS ? 'C' : '-');
        char c3 = s.mut3 == MUT_DEEP_ROOTS ? 'R' : (s.mut3 == MUT_BROODLINK ? 'B' : '-');
        return "" + c1 + '/' + c2 + '/' + c3;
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

    private static void stampRadialThreat(float[] grid, float worldX, float worldY, float amount) {
        if (grid == null || amount <= 0f) return;
        int cx = mindustry.core.World.toTile(worldX) >> CELL_SHIFT;
        int cy = mindustry.core.World.toTile(worldY) >> CELL_SHIFT;
        int r = THREAT_RADIUS_CELLS;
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
        ColonyState state = get(team);
        if (state == null || amount <= 0f) return;
        stampRadialThreat(state.groundThreat, worldX, worldY, amount);
        if (NeoplasmSettings.globalDeathAvoidance && amount >= 1.5f && RVars.pathfinderCustom != null) {
            RVars.pathfinderCustom.markThreatDirty(team);
        }
    }

    public static void addAirThreat(Team team, float worldX, float worldY, float amount) {
        ColonyState state = get(team);
        if (state == null || amount <= 0f) return;
        stampRadialThreat(state.airThreat, worldX, worldY, amount);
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

    /**
     * Thread-safe O(1) extra flowfield cost fed directly into PathfinderCustom.updateFrontier()
     * so the entire swarm & cord network globally routes around fortified killzones & scorched firebreaks!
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
            if (state != null && state.totalOrgans > 0) {
                float t = sampleGrid(state.groundThreat, tileX, tileY);
                if (t > 0.15f) {
                    penalty += Math.min(140, Math.round(t * (isCord ? 8f : 14f)));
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

    /** Writes full colony intelligence (threat grids, stage, adrenal, assault, heal hints, cauterized tiles). */
    public static void writeSnapshot(DataOutput out) throws IOException {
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
            // v3 per-team strain, 3-tier Mutation Tree & Hive Sovereign vascular shock
            out.writeByte(s.strain);
            out.writeByte(s.mut1);
            out.writeByte(s.mut2);
            out.writeByte(s.mut3);
            out.writeFloat(s.vascularShockTime);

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
                int rawStrain = in.readByte();
                s.strain = rawStrain < 0 ? -1 : Mathf.clamp(rawStrain, STRAIN_ADAPTIVE, STRAIN_PLAGUE);
                s.mut1 = Mathf.clamp(in.readByte(), 0, 2);
                s.mut2 = Mathf.clamp(in.readByte(), 0, 2);
                s.mut3 = Mathf.clamp(in.readByte(), 0, 2);
                s.vascularShockTime = Math.max(0f, in.readFloat());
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
