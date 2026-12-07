package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.math.Mathf;
import arc.math.geom.Point2;
import arc.struct.IntFloatMap;
import arc.struct.IntMap;
import arc.util.Time;
import classicMod.content.RFx;
import classicMod.content.RUnitTypes;
import mindustry.Vars;
import mindustry.entities.Units;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Unit;
import mindustry.type.UnitType;
import mindustry.world.Tile;

/**
 * Central biological nervous system for each Neoplasm team.
 * Tracks colony maturity stages (1-4), coarse shared threat memory, adrenal surge waves,
 * dynamic unit pacing, and severed-artery regeneration hints with O(1) runtime overhead.
 */
public class NeoplasmColonyManager {
    private static final int CELL_SHIFT = 1; // 2x2 tile threat cells
    private static final float MAX_THREAT = 12f;
    private static final float ADRENAL_DURATION = 60f * 15f; // 15 seconds
    private static final float HEAL_HINT_TTL = 60f * 20f;    // 20 seconds
    private static final int MAX_HEAL_HINTS = 48;

    private static boolean initialized = false;
    private static int gridW = 1, gridH = 1;
    private static final IntMap<ColonyState> colonies = new IntMap<>();
    private static float lastDecayTime = 0f;

    public static class ColonyState {
        public final Team team;
        public float[] threat;

        public int hearts;
        public int drills;
        public int crafters;
        public int spawners;
        public int turrets;
        public int cords;
        public int totalOrgans;

        public int stage = 1;
        public float adrenalCharge = 0f;
        public float adrenalTime = 0f;
        public float lastSyncTime = -999f;

        /** Packed tile pos -> expiry Time.time for cords destroyed by combat that should regrow. */
        public final IntFloatMap healHints = new IntFloatMap();

        public ColonyState(Team team) {
            this.team = team;
            this.threat = new float[Math.max(1, gridW * gridH)];
        }

        public void resizeGrid(int w, int h) {
            int size = Math.max(1, w * h);
            if (threat == null || threat.length != size) {
                threat = new float[size];
            } else {
                java.util.Arrays.fill(threat, 0f);
            }
            healHints.clear();
            hearts = drills = crafters = spawners = turrets = cords = totalOrgans = 0;
            stage = 1;
            adrenalCharge = 0f;
            adrenalTime = 0f;
            lastSyncTime = -999f;
        }

        public boolean isAdrenalActive() {
            return adrenalTime > 0f;
        }

        public int unitBudget() {
            return Mathf.clamp(14 + hearts * 14 + spawners * 3, 16, 92);
        }

        public void syncFromTeam() {
            if (team == null || team.data() == null || team.data().buildings == null) return;
            int h = 0, d = 0, cr = 0, sp = 0, tu = 0, co = 0, all = 0;
            for (Building b : team.data().buildings) {
                if (b == null || !b.isValid()) continue;
                if (b instanceof NeoplasmBlock.NeoplasmBuilding) {
                    all++;
                    if (b instanceof CausticHeart.HeartBuilding) h++;
                    else if (b instanceof CausticDrill.CausticDrillBuild) d++;
                    else if (b instanceof CausticCrafter.CausticCrafterBuild) cr++;
                    else if (b instanceof CausticSpawner.CausticSpawnerBuild) sp++;
                    else if (b instanceof CausticTurret.CausticTurretBuild) tu++;
                    else if (b instanceof CausticCord.CordBuild) co++;
                }
            }
            hearts = h;
            drills = d;
            crafters = cr;
            spawners = sp;
            turrets = tu;
            cords = co;
            totalOrgans = all;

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
                addThreat(u.team, u.x, u.y, u.type == RUnitTypes.pallium ? 4.5f : 2.2f);
                chargeAdrenal(u.team, 0.045f);
            }
        });

        Events.on(EventType.BlockDestroyEvent.class, e -> {
            Tile tile = e.tile;
            if (tile == null || tile.build == null) return;
            if (tile.build instanceof NeoplasmBlock.NeoplasmBuilding nb && !nb.deathImminent()) {
                // Only record combat kills (not natural severance starvation) as threats and heal hints.
                Team team = nb.team;
                addThreat(team, tile.worldx(), tile.worldy(), nb instanceof CausticHeart.HeartBuilding ? 5.0f : 1.6f);
                chargeAdrenal(team, nb instanceof CausticHeart.HeartBuilding ? 0.35f : 0.025f);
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
        for (ColonyState state : colonies.values()) {
            state.resizeGrid(gridW, gridH);
        }
        colonies.clear();
    }

    public static ColonyState get(Team team) {
        if (team == null) return null;
        ColonyState state = colonies.get(team.id);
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
            colonies.put(team.id, state);
        }
        return state;
    }

    public static boolean isNeoplasmTeam(Team team) {
        if (team == null) return false;
        ColonyState state = colonies.get(team.id);
        return state != null && state.totalOrgans > 0;
    }

    /** Called by Hearts during update(); self-throttled per team so multiple Hearts don't double-tick. */
    public static void tickColony(Team team, CausticHeart.HeartBuilding caller) {
        ColonyState state = get(team);
        if (state == null) return;

        float now = Time.time;
        if (now - state.lastSyncTime >= 45f) {
            float dt = Math.min(Math.max(now - state.lastSyncTime, 0f), 120f);
            state.lastSyncTime = now;
            state.syncFromTeam();

            if (state.adrenalTime > 0f) {
                state.adrenalTime = Math.max(0f, state.adrenalTime - dt);
            } else {
                // Slow organic adrenal build-up once colony reaches Stage 2+.
                float passiveRate = state.stage >= 2 ? (0.00055f * state.stage) : 0.0002f;
                state.adrenalCharge = Math.min(1f, state.adrenalCharge + dt * passiveRate);
                if (state.adrenalCharge >= 1f && (state.spawners > 0 || state.turrets > 0)) {
                    triggerAdrenalSurge(team, caller);
                }
            }

            // Expire old heal hints lazily.
            if (state.healHints.size > 0) {
                var keys = state.healHints.keys();
                arc.struct.IntSeq expired = null;
                while (keys.hasNext) {
                    int k = keys.next();
                    if (state.healHints.get(k, 0f) <= now) {
                        if (expired == null) expired = new arc.struct.IntSeq();
                        expired.add(k);
                    }
                }
                if (expired != null) {
                    for (int i = 0; i < expired.size; i++) state.healHints.remove(expired.get(i), 0f);
                }
            }
        }

        // Decay threat grids globally every ~1 second.
        if (now - lastDecayTime >= 60f) {
            lastDecayTime = now;
            for (ColonyState c : colonies.values()) {
                float[] arr = c.threat;
                for (int i = 0; i < arr.length; i++) {
                    if (arr[i] > 0.02f) arr[i] *= 0.94f;
                    else arr[i] = 0f;
                }
            }
        }
    }

    public static void triggerAdrenalSurge(Team team, CausticHeart.HeartBuilding origin) {
        ColonyState state = get(team);
        if (state == null) return;
        state.adrenalCharge = 0f;
        state.adrenalTime = ADRENAL_DURATION;
        if (origin != null) {
            RFx.adrenalPulse.at(origin.x, origin.y);
        }
    }

    public static void chargeAdrenal(Team team, float amount) {
        ColonyState state = get(team);
        if (state == null || state.isAdrenalActive()) return;
        state.adrenalCharge = Mathf.clamp(state.adrenalCharge + amount);
    }

    public static boolean isAdrenalActive(Team team) {
        ColonyState state = colonies.get(team.id);
        return state != null && state.isAdrenalActive();
    }

    public static int getStage(Team team) {
        ColonyState state = colonies.get(team.id);
        return state != null ? state.stage : 1;
    }

    public static void addThreat(Team team, float worldX, float worldY, float amount) {
        ColonyState state = get(team);
        if (state == null || state.threat == null || amount <= 0f) return;
        int cx = ((int) (worldX / Vars.tilesize)) >> CELL_SHIFT;
        int cy = ((int) (worldY / Vars.tilesize)) >> CELL_SHIFT;

        for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
                int nx = cx + dx;
                int ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
                int idx = nx + ny * gridW;
                if (idx >= 0 && idx < state.threat.length) {
                    float falloff = (dx == 0 && dy == 0) ? 1f : 0.45f;
                    state.threat[idx] = Math.min(MAX_THREAT, state.threat[idx] + amount * falloff);
                }
            }
        }
    }

    public static float getThreat(Team team, int tileX, int tileY) {
        if (team == null) return 0f;
        ColonyState state = colonies.get(team.id);
        if (state == null || state.threat == null) return 0f;
        int cx = tileX >> CELL_SHIFT;
        int cy = tileY >> CELL_SHIFT;
        if (cx < 0 || cy < 0 || cx >= gridW || cy >= gridH) return 0f;
        int idx = cx + cy * gridW;
        return (idx >= 0 && idx < state.threat.length) ? state.threat[idx] : 0f;
    }

    public static float getThreat(Team team, Tile tile) {
        return tile != null ? getThreat(team, tile.x, tile.y) : 0f;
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
        if (team == null || tile == null) return false;
        ColonyState state = colonies.get(team.id);
        if (state == null || state.healHints.size == 0) return false;
        float exp = state.healHints.get(Point2.pack(tile.x, tile.y), 0f);
        return exp > Time.time;
    }

    public static void clearHealHint(Team team, Tile tile) {
        if (team == null || tile == null) return;
        ColonyState state = colonies.get(team.id);
        if (state != null) state.healHints.remove(Point2.pack(tile.x, tile.y), 0f);
    }

    /** Dynamic organic population budget scaling smoothly with colony infrastructure. */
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

        // General combat brood budget scaled by Hearts and Brood Pods.
        return team.data().unitCount < state.unitBudget();
    }
}
