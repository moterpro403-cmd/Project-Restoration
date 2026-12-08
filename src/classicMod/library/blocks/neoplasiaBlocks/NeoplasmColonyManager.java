package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.math.Mathf;
import arc.math.geom.Point2;
import arc.math.geom.Vec2;
import arc.struct.IntFloatMap;
import arc.struct.IntSeq;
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
import mindustry.gen.Groups;
import mindustry.gen.Unit;
import mindustry.type.UnitType;
import mindustry.world.Tile;

import java.util.Arrays;

/**
 * Central biological nervous system for each Neoplasm team.
 * Tracks colony maturity stages (1-4), split Ground vs. Air global death-avoidance threat grids,
 * adaptive brood counter-picking, coordinated assault waves, adrenal surges, and artery self-healing.
 */
public class NeoplasmColonyManager {
    private static final int CELL_SHIFT = 1; // 2x2 tile threat cells
    private static final int THREAT_RADIUS_CELLS = 5; // 10 tiles = 80px radius (160px killzone diameter)
    private static final float MAX_THREAT = 14f;
    private static final float ADRENAL_DURATION = 60f * 15f; // 15 seconds
    private static final float ASSAULT_DURATION = 60f * 22f; // 22 seconds coordinated wave push
    private static final float HEAL_HINT_TTL = 60f * 20f;    // 20 seconds
    private static final int MAX_HEAL_HINTS = 48;

    private static boolean initialized = false;
    private static volatile int gridW = 1, gridH = 1;
    /** Direct O(1), thread-safe team-ID indexed lookup (safe for background PathfinderCustom thread). */
    private static final ColonyState[] teamStates = new ColonyState[256];
    private static float lastDecayTime = 0f;

    public static class ColonyState {
        public final Team team;
        public volatile float[] groundThreat;
        public volatile float[] airThreat;

        public int hearts;
        public int drills;
        public int crafters;
        public int spawners;
        public int turrets;
        public int cords;
        public int totalOrgans;
        public int combatUnits;

        public int stage = 1;
        public float adrenalCharge = 0f;
        public float adrenalTime = 0f;
        public float assaultTime = 0f;
        public float lastSyncTime = -999f;

        /** Rolling combat losses for adaptive brood counter-picking (air vs. armored ground). */
        public float recentGroundLosses = 0f;
        public float recentAirLosses = 0f;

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
            hearts = drills = crafters = spawners = turrets = cords = totalOrgans = combatUnits = 0;
            stage = 1;
            adrenalCharge = 0f;
            adrenalTime = 0f;
            assaultTime = 0f;
            recentGroundLosses = 0f;
            recentAirLosses = 0f;
            rallyX = rallyY = -1f;
            lastSyncTime = -999f;
        }

        public boolean isAdrenalActive() {
            return adrenalTime > 0f;
        }

        public boolean isAssaultActive() {
            return !NeoplasmSettings.coordinatedAssaults || adrenalTime > 0f || assaultTime > 0f;
        }

        public int rallyThreshold() {
            return Math.max(4, 3 + stage * 2);
        }

        public int unitBudget() {
            int base = Mathf.clamp(14 + hearts * 14 + spawners * 3, 16, 92);
            return Mathf.clamp(Math.round(base * NeoplasmSettings.unitBudgetScale), 8, 160);
        }

        public void syncFromTeam() {
            if (team == null || team.data() == null || team.data().buildings == null) return;
            int h = 0, d = 0, cr = 0, sp = 0, tu = 0, co = 0, all = 0;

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

            // Organic colony maturation stages 1 -> 4
            int newStage = 1;
            if (hearts >= 2 || (drills >= 1 && totalOrgans >= 24)) newStage = 2;
            if ((hearts >= 2 && totalOrgans >= 65) || (crafters >= 1 && spawners >= 2 && totalOrgans >= 45)) newStage = 3;
            if ((hearts >= 3 && totalOrgans >= 120) || (hearts >= 2 && crafters >= 1 && spawners >= 5)) newStage = 4;
            stage = Math.max(stage, newStage);
            if (hearts == 0) stage = 1;
        }
    }

    public static void init() {
        if (initialized) return;
        initialized = true;

        Events.on(EventType.WorldLoadEvent.class, e -> resetWorld());
        Events.on(EventType.ResetEvent.class, e -> resetWorld());

        Events.on(EventType.UnitDestroyEvent.class, e -> {
            Unit u = e.unit;
            if (u == null || u.team == null) return;
            if (isNeoplasmTeam(u.team)) {
                ColonyState state = get(u.team);
                float weight = u.type == RUnitTypes.pallium ? 4.8f : (u.type == RUnitTypes.mule ? 3.2f : 2.4f);
                if (u.isFlying()) {
                    addAirThreat(u.team, u.x, u.y, weight);
                    if (state != null) state.recentAirLosses = Math.min(30f, state.recentAirLosses + (u.type == RUnitTypes.pallium ? 2.5f : 1f));
                } else {
                    addGroundThreat(u.team, u.x, u.y, weight);
                    if (state != null && u.type != RUnitTypes.blob) {
                        state.recentGroundLosses = Math.min(30f, state.recentGroundLosses + (u.type == RUnitTypes.mule ? 1.8f : 1f));
                    }
                }
                chargeAdrenal(u.team, 0.045f * NeoplasmSettings.difficultyAdrenalMult());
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

    public static void resetWorld() {
        int w = Vars.world != null ? Vars.world.width() : 64;
        int h = Vars.world != null ? Vars.world.height() : 64;
        gridW = Math.max(1, (w + 1) >> CELL_SHIFT);
        gridH = Math.max(1, (h + 1) >> CELL_SHIFT);
        lastDecayTime = Time.time;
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
            if (Vars.world != null) {
                int expectedW = Math.max(1, (Vars.world.width() + 1) >> CELL_SHIFT);
                int expectedH = Math.max(1, (Vars.world.height() + 1) >> CELL_SHIFT);
                if (expectedW != gridW || expectedH != gridH) {
                    gridW = expectedW;
                    gridH = expectedH;
                }
            }
            state = new ColonyState(team);
            teamStates[team.id] = state;
        }
        return state;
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

            if (state.adrenalTime > 0f) {
                state.adrenalTime = Math.max(0f, state.adrenalTime - dt);
            } else {
                // Slow organic adrenal build-up once colony has active economy.
                float passiveRate = (state.stage >= 2 ? (0.00055f * state.stage) : 0.0002f) * NeoplasmSettings.difficultyAdrenalMult();
                state.adrenalCharge = Math.min(1f, state.adrenalCharge + dt * passiveRate);
                if (state.adrenalCharge >= 1f && (state.spawners > 0 || state.drills > 0)) {
                    triggerAdrenalSurge(team, caller);
                }
            }

            if (state.assaultTime > 0f) {
                state.assaultTime = Math.max(0f, state.assaultTime - dt);
            } else if (NeoplasmSettings.coordinatedAssaults && state.combatUnits >= state.rallyThreshold()) {
                launchAssaultWave(team, caller);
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

        // Decay threat grids & loss counters globally every ~1 second.
        if (now - lastDecayTime >= 60f) {
            lastDecayTime = now;
            for (int t = 0; t < teamStates.length; t++) {
                ColonyState c = teamStates[t];
                if (c == null) continue;
                decayArray(c.groundThreat);
                decayArray(c.airThreat);
                c.recentGroundLosses = c.recentGroundLosses > 0.05f ? c.recentGroundLosses * 0.94f : 0f;
                c.recentAirLosses = c.recentAirLosses > 0.05f ? c.recentAirLosses * 0.94f : 0f;
            }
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
    }

    public static void launchAssaultWave(Team team, CausticHeart.HeartBuilding origin) {
        ColonyState state = get(team);
        if (state == null) return;
        state.assaultTime = ASSAULT_DURATION;
        if (origin != null) {
            RFx.sporeHatch.at(origin.x, origin.y, mindustry.graphics.Pal.neoplasm1);
        }
    }

    public static void chargeAdrenal(Team team, float amount) {
        ColonyState state = get(team);
        if (state == null || state.isAdrenalActive()) return;
        state.adrenalCharge = Mathf.clamp(state.adrenalCharge + amount);
    }

    public static boolean isAdrenalActive(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) return false;
        ColonyState state = teamStates[team.id];
        return state != null && state.isAdrenalActive();
    }

    public static boolean isAssaulting(Team team) {
        if (!NeoplasmSettings.coordinatedAssaults) return true;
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
        int cx = ((int) (worldX / Vars.tilesize)) >> CELL_SHIFT;
        int cy = ((int) (worldY / Vars.tilesize)) >> CELL_SHIFT;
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
     * so the entire swarm & cord network globally routes around fortified killzones from across the map!
     */
    public static int getGlobalFlowPenalty(int teamId, int tileX, int tileY, boolean isCord) {
        if (!NeoplasmSettings.globalDeathAvoidance) return 0;
        if (teamId < 0 || teamId >= teamStates.length) return 0;
        ColonyState state = teamStates[teamId];
        if (state == null || state.totalOrgans <= 0) return 0;
        float t = sampleGrid(state.groundThreat, tileX, tileY);
        if (t <= 0.15f) return 0;
        return Math.min(140, Math.round(t * (isCord ? 8f : 14f)));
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
            return existing < 6 + state.hearts * 3;
        }
        if (type == RUnitTypes.matte) {
            return existing < Math.max(1, state.hearts);
        }
        if (type == RUnitTypes.pallium) {
            return state.stage >= 2 && existing < Math.max(1, (state.hearts + 1) / 2);
        }
        if (type == RUnitTypes.hydroBomber) {
            return existing < 4 + state.hearts * 2;
        }

        // General combat brood budget scaled by Hearts, Brood Pods, and user setting.
        return team.data().unitCount < state.unitBudget();
    }
}
