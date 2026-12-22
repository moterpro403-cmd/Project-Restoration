package classicMod.library.ai;

import arc.Events;
import arc.math.Mathf;
import arc.util.Time;
import mindustry.Vars;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.world.Tile;

import java.util.Arrays;

/**
 * Dedicated, independent Machine Tactical Kill-Zone Grid for the Ferro-Swarm faction.
 * Completely decoupled from Biological Neoplasm's {@code NeoplasmColonyManager} organic death heatmap:
 * <ul>
 *   <li>Uses precision 4x4 tile tactical telemetry sectors instead of Neoplasm's 2x2 organic pheromone cells.</li>
 *   <li>Stage/Generation-gated machine intelligence: Stage 1 / Gen 1 automata have near-zero avoidance
 *       ({@code 0.10x}), volatile RAM decay, and no retreat behavior, making early-game Ferro forces
 *       highly vulnerable to starter defenses.</li>
 *   <li>At Stage 2+ / Gen 2+ and with LIDAR Spires, the Swarm compiles persistent turret kill-zone
 *       telemetry and flanks with precision — without ever reading or mutating Neoplasm's death heatmap.</li>
 * </ul>
 */
public class FerroTacticalGrid {
    private static final int SECTOR_SHIFT = 2; // 4x4 tile sectors (32px)
    private static final int KERNEL_RADIUS = 2; // 96px precision turret kill-zone radius
    public static final float MAX_RISK = 12f;

    private static boolean initialized = false;
    private static volatile int gridW = 1, gridH = 1;
    private static final TeamGrid[] teamGrids = new TeamGrid[256];
    private static float lastDecayTime = 0f;

    public static class TeamGrid {
        public final Team team;
        public volatile float[] groundRisk;
        public volatile float[] airRisk;
        public volatile int stage = 1;
        public volatile int gen = 1;
        public volatile int lidarCount = 0;

        public TeamGrid(Team team) {
            this.team = team;
            int sz = Math.max(1, gridW * gridH);
            this.groundRisk = new float[sz];
            this.airRisk = new float[sz];
        }

        public void resize(int w, int h) {
            int sz = Math.max(1, w * h);
            if (groundRisk == null || groundRisk.length != sz) {
                groundRisk = new float[sz];
            } else {
                Arrays.fill(groundRisk, 0f);
            }
            if (airRisk == null || airRisk.length != sz) {
                airRisk = new float[sz];
            } else {
                Arrays.fill(airRisk, 0f);
            }
            stage = 1;
            gen = 1;
            lidarCount = 0;
        }
    }

    public static void init() {
        if (initialized) return;
        initialized = true;

        Events.on(EventType.ResetEvent.class, e -> resetWorld());
        Events.on(EventType.WorldLoadBeginEvent.class, e -> resetWorld());
        Events.on(EventType.WorldLoadEvent.class, e -> resetWorld());
        Events.run(EventType.Trigger.update, FerroTacticalGrid::updateDecay);
    }

    public static void resetWorld() {
        int w = (Vars.world != null && Vars.world.width() > 0) ? Vars.world.width() : 64;
        int h = (Vars.world != null && Vars.world.height() > 0) ? Vars.world.height() : 64;
        gridW = Math.max(1, (w >> SECTOR_SHIFT) + 1);
        gridH = Math.max(1, (h >> SECTOR_SHIFT) + 1);
        for (int i = 0; i < teamGrids.length; i++) {
            if (teamGrids[i] != null) {
                teamGrids[i].resize(gridW, gridH);
            }
        }
        lastDecayTime = Time.time;
    }

    public static TeamGrid get(Team team) {
        if (team == null || team.id < 0 || team.id >= teamGrids.length) return null;
        TeamGrid g = teamGrids[team.id];
        if (g == null) {
            ensureGridSize();
            g = new TeamGrid(team);
            teamGrids[team.id] = g;
        }
        return g;
    }

    private static void ensureGridSize() {
        if (Vars.world == null || Vars.world.width() <= 0 || Vars.world.height() <= 0) return;
        int targetW = Math.max(1, (Vars.world.width() >> SECTOR_SHIFT) + 1);
        int targetH = Math.max(1, (Vars.world.height() >> SECTOR_SHIFT) + 1);
        if (targetW != gridW || targetH != gridH) {
            gridW = targetW;
            gridH = targetH;
            for (int i = 0; i < teamGrids.length; i++) {
                if (teamGrids[i] != null) {
                    teamGrids[i].resize(gridW, gridH);
                }
            }
        }
    }

    public static void setSwarmIntel(Team team, int stage, int gen, int lidarCount) {
        TeamGrid g = get(team);
        if (g == null) return;
        g.stage = Math.max(1, stage);
        g.gen = Math.max(1, gen);
        g.lidarCount = Math.max(0, lidarCount);
    }

    /**
     * Intelligence scaling factor for Ferro kill-zone avoidance:
     * Stage 1 / Gen 1 automata have near-zero tactical awareness (0.10x), growing through
     * Stage 2 (0.48x), Stage 3+ (0.85x), and LIDAR Spire telemetry (+0.15x each, max 1.15x).
     */
    public static float getIntelFactor(Team team) {
        TeamGrid g = get(team);
        if (g == null) return 0.10f;
        int tier = Math.max(g.stage, g.gen);
        float base;
        if (tier <= 1) base = 0.10f;
        else if (tier == 2) base = 0.48f;
        else base = 0.85f;
        float lidarBonus = Math.min(2, g.lidarCount) * 0.15f;
        return Math.min(1.15f, base + lidarBonus);
    }

    /** Early Stage 1 / Gen 1 Ferro automata are disposable and do not perform tactical retreats. */
    public static boolean canRetreat(Team team) {
        TeamGrid g = get(team);
        return g != null && (g.stage >= 2 || g.gen >= 2);
    }

    public static void recordGroundKillZone(Team team, float wx, float wy, float severity) {
        stamp(team, wx, wy, severity, false);
    }

    public static void recordAirKillZone(Team team, float wx, float wy, float severity) {
        stamp(team, wx, wy, severity, true);
    }

    /** Active LIDAR Spire telemetry: paints detected hostile turrets into Ferro's tactical kill-zone grid. */
    public static void markTurretTelemetry(Team team, float wx, float wy, boolean targetsAir, boolean targetsGround, float severity) {
        if (targetsAir) stamp(team, wx, wy, severity, true);
        if (targetsGround) stamp(team, wx, wy, severity, false);
    }

    private static void stamp(Team team, float wx, float wy, float severity, boolean air) {
        TeamGrid g = get(team);
        if (g == null || severity <= 0f) return;
        ensureGridSize();
        float[] arr = air ? g.airRisk : g.groundRisk;
        int gw = gridW, gh = gridH;
        if (arr == null || arr.length != gw * gh) return;

        int cx = Mathf.clamp(Mathf.floor(wx / Vars.tilesize) >> SECTOR_SHIFT, 0, gw - 1);
        int cy = Mathf.clamp(Mathf.floor(wy / Vars.tilesize) >> SECTOR_SHIFT, 0, gh - 1);
        for (int dy = -KERNEL_RADIUS; dy <= KERNEL_RADIUS; dy++) {
            int sy = cy + dy;
            if (sy < 0 || sy >= gh) continue;
            for (int dx = -KERNEL_RADIUS; dx <= KERNEL_RADIUS; dx++) {
                int sx = cx + dx;
                if (sx < 0 || sx >= gw) continue;
                float dist = (float) Math.sqrt(dx * dx + dy * dy);
                if (dist > KERNEL_RADIUS + 0.35f) continue;
                float falloff = Math.max(0f, 1f - dist / (KERNEL_RADIUS + 0.6f));
                int idx = sy * gw + sx;
                arr[idx] = Math.min(MAX_RISK, arr[idx] + severity * falloff);
            }
        }
    }

    public static float getGroundRisk(Team team, Tile tile) {
        if (tile == null) return 0f;
        return sampleRisk(team, tile.worldx(), tile.worldy(), false, true);
    }

    public static float sampleGroundRisk(Team team, float wx, float wy) {
        return sampleRisk(team, wx, wy, false, true);
    }

    public static float sampleAirRisk(Team team, float wx, float wy) {
        return sampleRisk(team, wx, wy, true, true);
    }

    public static float getRawGroundRisk(Team team, float wx, float wy) {
        return sampleRisk(team, wx, wy, false, false);
    }

    public static float getRawAirRisk(Team team, float wx, float wy) {
        return sampleRisk(team, wx, wy, true, false);
    }

    private static float sampleRisk(Team team, float wx, float wy, boolean air, boolean scaleByIntel) {
        TeamGrid g = (team != null && team.id >= 0 && team.id < teamGrids.length) ? teamGrids[team.id] : null;
        if (g == null) return 0f;
        float[] arr = air ? g.airRisk : g.groundRisk;
        int gw = gridW, gh = gridH;
        if (arr == null || arr.length != gw * gh) return 0f;

        float fx = (wx / (Vars.tilesize * (1 << SECTOR_SHIFT))) - 0.5f;
        float fy = (wy / (Vars.tilesize * (1 << SECTOR_SHIFT))) - 0.5f;
        int x0 = Mathf.clamp(Mathf.floor(fx), 0, gw - 1);
        int y0 = Mathf.clamp(Mathf.floor(fy), 0, gh - 1);
        int x1 = Math.min(gw - 1, x0 + 1);
        int y1 = Math.min(gh - 1, y0 + 1);
        float tx = Mathf.clamp(fx - x0, 0f, 1f);
        float ty = Mathf.clamp(fy - y0, 0f, 1f);

        float v00 = arr[y0 * gw + x0];
        float v10 = arr[y0 * gw + x1];
        float v01 = arr[y1 * gw + x0];
        float v11 = arr[y1 * gw + x1];
        float raw = Mathf.lerp(Mathf.lerp(v00, v10, tx), Mathf.lerp(v01, v11, tx), ty);
        return scaleByIntel ? (raw * getIntelFactor(team)) : raw;
    }

    private static void updateDecay() {
        if (Vars.state == null || !Vars.state.isPlaying() || Vars.state.isPaused()) return;
        if (Time.time - lastDecayTime < 120f) return; // every 2 seconds
        lastDecayTime = Time.time;

        for (int i = 0; i < teamGrids.length; i++) {
            TeamGrid g = teamGrids[i];
            if (g == null) continue;
            // Stage 1 / Gen 1 has volatile short-term buffer flush; Stage 2+ retains tactical telemetry!
            float decay = (g.stage <= 1 && g.gen <= 1) ? 0.55f : 0.91f;
            decayArray(g.groundRisk, decay);
            decayArray(g.airRisk, decay);
        }
    }

    private static void decayArray(float[] arr, float factor) {
        if (arr == null) return;
        for (int i = 0; i < arr.length; i++) {
            float v = arr[i];
            if (v > 0f) {
                v *= factor;
                arr[i] = (v < 0.08f) ? 0f : v;
            }
        }
    }

    private static float toFloat(Object o, float def) {
        return (o instanceof Number) ? ((Number) o).floatValue() : def;
    }

    private static int toInt(Object o, int def) {
        return (o instanceof Number) ? ((Number) o).intValue() : def;
    }

    /**
     * Rhino & Android 14+ DexClassLoader-safe universal reflection bridge (all Object args avoid
     * primitive float/int unboxing mismatches across JVM/ART Rhino builds).
     */
    public static Object jsInvoke(String op, Object a0, Object a1, Object a2, Object a3, Object a4) {
        if (op == null) return null;
        Team team = (a0 instanceof Team) ? (Team) a0 : null;
        switch (op) {
            case "recordGround":
                recordGroundKillZone(team, toFloat(a1, 0f), toFloat(a2, 0f), toFloat(a3, 0f));
                return null;
            case "recordAir":
                recordAirKillZone(team, toFloat(a1, 0f), toFloat(a2, 0f), toFloat(a3, 0f));
                return null;
            case "setIntel":
                setSwarmIntel(team, toInt(a1, 1), toInt(a2, 1), toInt(a3, 0));
                return null;
            case "markTurret": {
                int mask = toInt(a3, 3);
                markTurretTelemetry(team, toFloat(a1, 0f), toFloat(a2, 0f), (mask & 1) != 0, (mask & 2) != 0, toFloat(a4, 1.4f));
                return null;
            }
            case "getRawGround":
                return getRawGroundRisk(team, toFloat(a1, 0f), toFloat(a2, 0f));
            case "getRawAir":
                return getRawAirRisk(team, toFloat(a1, 0f), toFloat(a2, 0f));
            case "sampleGround":
                return sampleGroundRisk(team, toFloat(a1, 0f), toFloat(a2, 0f));
            case "sampleAir":
                return sampleAirRisk(team, toFloat(a1, 0f), toFloat(a2, 0f));
            case "getIntelFactor":
                return getIntelFactor(team);
            case "canRetreat":
                return canRetreat(team);
            default:
                return null;
        }
    }
}
