/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Events
 *  arc.math.Mathf
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.game.EventType$ResetEvent
 *  mindustry.game.EventType$Trigger
 *  mindustry.game.EventType$WorldLoadBeginEvent
 *  mindustry.game.EventType$WorldLoadEvent
 *  mindustry.game.Team
 *  mindustry.world.Tile
 */
package classicMod.library.ai;

import arc.Events;
import arc.math.Mathf;
import arc.util.Time;
import java.util.Arrays;
import mindustry.Vars;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.world.Tile;

public class FerroTacticalGrid {
    private static final int SECTOR_SHIFT = 2;
    private static final int KERNEL_RADIUS = 2;
    public static final float MAX_RISK = 12.0f;
    private static boolean initialized = false;
    private static volatile int gridW = 1;
    private static volatile int gridH = 1;
    private static final TeamGrid[] teamGrids = new TeamGrid[256];
    private static float lastDecayTime = 0.0f;

    public static void init() {
        if (initialized) {
            return;
        }
        initialized = true;
        Events.on(EventType.ResetEvent.class, e -> FerroTacticalGrid.resetWorld());
        Events.on(EventType.WorldLoadBeginEvent.class, e -> FerroTacticalGrid.resetWorld());
        Events.on(EventType.WorldLoadEvent.class, e -> FerroTacticalGrid.resetWorld());
        Events.run((Object)EventType.Trigger.update, FerroTacticalGrid::updateDecay);
    }

    public static void resetWorld() {
        int w = Vars.world != null && Vars.world.width() > 0 ? Vars.world.width() : 64;
        int h = Vars.world != null && Vars.world.height() > 0 ? Vars.world.height() : 64;
        gridW = Math.max(1, (w >> 2) + 1);
        gridH = Math.max(1, (h >> 2) + 1);
        for (int i = 0; i < teamGrids.length; ++i) {
            if (teamGrids[i] == null) continue;
            teamGrids[i].resize(gridW, gridH);
        }
        lastDecayTime = Time.time;
    }

    public static TeamGrid get(Team team) {
        if (team == null || team.id < 0 || team.id >= teamGrids.length) {
            return null;
        }
        TeamGrid g = teamGrids[team.id];
        if (g == null) {
            FerroTacticalGrid.ensureGridSize();
            FerroTacticalGrid.teamGrids[team.id] = g = new TeamGrid(team);
        }
        return g;
    }

    private static void ensureGridSize() {
        if (Vars.world == null || Vars.world.width() <= 0 || Vars.world.height() <= 0) {
            return;
        }
        int targetW = Math.max(1, (Vars.world.width() >> 2) + 1);
        int targetH = Math.max(1, (Vars.world.height() >> 2) + 1);
        if (targetW != gridW || targetH != gridH) {
            gridW = targetW;
            gridH = targetH;
            for (int i = 0; i < teamGrids.length; ++i) {
                if (teamGrids[i] == null) continue;
                teamGrids[i].resize(gridW, gridH);
            }
        }
    }

    public static void setSwarmIntel(Team team, int stage, int gen, int lidarCount) {
        TeamGrid g = FerroTacticalGrid.get(team);
        if (g == null) {
            return;
        }
        g.stage = Math.max(1, stage);
        g.gen = Math.max(1, gen);
        g.lidarCount = Math.max(0, lidarCount);
    }

    public static float getIntelFactor(Team team) {
        TeamGrid g = FerroTacticalGrid.get(team);
        if (g == null) {
            return 0.1f;
        }
        int tier = Math.max(g.stage, g.gen);
        float base = tier <= 1 ? 0.1f : (tier == 2 ? 0.48f : 0.85f);
        float lidarBonus = (float)Math.min(2, g.lidarCount) * 0.15f;
        return Math.min(1.15f, base + lidarBonus);
    }

    public static boolean canRetreat(Team team) {
        TeamGrid g = FerroTacticalGrid.get(team);
        return g != null && (g.stage >= 2 || g.gen >= 2);
    }

    public static void recordGroundKillZone(Team team, float wx, float wy, float severity) {
        FerroTacticalGrid.stamp(team, wx, wy, severity, false);
    }

    public static void recordAirKillZone(Team team, float wx, float wy, float severity) {
        FerroTacticalGrid.stamp(team, wx, wy, severity, true);
    }

    public static void markTurretTelemetry(Team team, float wx, float wy, boolean targetsAir, boolean targetsGround, float severity) {
        if (targetsAir) {
            FerroTacticalGrid.stamp(team, wx, wy, severity, true);
        }
        if (targetsGround) {
            FerroTacticalGrid.stamp(team, wx, wy, severity, false);
        }
    }

    private static void stamp(Team team, float wx, float wy, float severity, boolean air) {
        TeamGrid g = FerroTacticalGrid.get(team);
        if (g == null || severity <= 0.0f) {
            return;
        }
        FerroTacticalGrid.ensureGridSize();
        float[] arr = air ? g.airRisk : g.groundRisk;
        int gw = gridW;
        int gh = gridH;
        if (arr == null || arr.length != gw * gh) {
            return;
        }
        int cx = Mathf.clamp((int)(Mathf.floor((float)(wx / 8.0f)) >> 2), (int)0, (int)(gw - 1));
        int cy = Mathf.clamp((int)(Mathf.floor((float)(wy / 8.0f)) >> 2), (int)0, (int)(gh - 1));
        for (int dy = -2; dy <= 2; ++dy) {
            int sy = cy + dy;
            if (sy < 0 || sy >= gh) continue;
            for (int dx = -2; dx <= 2; ++dx) {
                float dist;
                int sx = cx + dx;
                if (sx < 0 || sx >= gw || (dist = (float)Math.sqrt(dx * dx + dy * dy)) > 2.35f) continue;
                float falloff = Math.max(0.0f, 1.0f - dist / 2.6f);
                int idx = sy * gw + sx;
                arr[idx] = Math.min(12.0f, arr[idx] + severity * falloff);
            }
        }
    }

    public static float getGroundRisk(Team team, Tile tile) {
        if (tile == null) {
            return 0.0f;
        }
        return FerroTacticalGrid.sampleRisk(team, tile.worldx(), tile.worldy(), false, true);
    }

    public static float sampleGroundRisk(Team team, float wx, float wy) {
        return FerroTacticalGrid.sampleRisk(team, wx, wy, false, true);
    }

    public static float sampleAirRisk(Team team, float wx, float wy) {
        return FerroTacticalGrid.sampleRisk(team, wx, wy, true, true);
    }

    public static float getRawGroundRisk(Team team, float wx, float wy) {
        return FerroTacticalGrid.sampleRisk(team, wx, wy, false, false);
    }

    public static float getRawAirRisk(Team team, float wx, float wy) {
        return FerroTacticalGrid.sampleRisk(team, wx, wy, true, false);
    }

    private static float sampleRisk(Team team, float wx, float wy, boolean air, boolean scaleByIntel) {
        TeamGrid g;
        TeamGrid teamGrid = g = team != null && team.id >= 0 && team.id < teamGrids.length ? teamGrids[team.id] : null;
        if (g == null) {
            return 0.0f;
        }
        float[] arr = air ? g.airRisk : g.groundRisk;
        int gw = gridW;
        int gh = gridH;
        if (arr == null || arr.length != gw * gh) {
            return 0.0f;
        }
        float fx = wx / 32.0f - 0.5f;
        float fy = wy / 32.0f - 0.5f;
        int x0 = Mathf.clamp((int)Mathf.floor((float)fx), (int)0, (int)(gw - 1));
        int y0 = Mathf.clamp((int)Mathf.floor((float)fy), (int)0, (int)(gh - 1));
        int x1 = Math.min(gw - 1, x0 + 1);
        int y1 = Math.min(gh - 1, y0 + 1);
        float tx = Mathf.clamp((float)(fx - (float)x0), (float)0.0f, (float)1.0f);
        float ty = Mathf.clamp((float)(fy - (float)y0), (float)0.0f, (float)1.0f);
        float v00 = arr[y0 * gw + x0];
        float v10 = arr[y0 * gw + x1];
        float v01 = arr[y1 * gw + x0];
        float v11 = arr[y1 * gw + x1];
        float raw = Mathf.lerp((float)Mathf.lerp((float)v00, (float)v10, (float)tx), (float)Mathf.lerp((float)v01, (float)v11, (float)tx), (float)ty);
        return scaleByIntel ? raw * FerroTacticalGrid.getIntelFactor(team) : raw;
    }

    private static void updateDecay() {
        if (Vars.state == null || !Vars.state.isPlaying() || Vars.state.isPaused()) {
            return;
        }
        if (Time.time - lastDecayTime < 120.0f) {
            return;
        }
        lastDecayTime = Time.time;
        for (int i = 0; i < teamGrids.length; ++i) {
            TeamGrid g = teamGrids[i];
            if (g == null) continue;
            float decay = g.stage <= 1 && g.gen <= 1 ? 0.55f : 0.91f;
            FerroTacticalGrid.decayArray(g.groundRisk, decay);
            FerroTacticalGrid.decayArray(g.airRisk, decay);
        }
    }

    private static void decayArray(float[] arr, float factor) {
        if (arr == null) {
            return;
        }
        for (int i = 0; i < arr.length; ++i) {
            float v = arr[i];
            if (!(v > 0.0f)) continue;
            arr[i] = (v *= factor) < 0.08f ? 0.0f : v;
        }
    }

    private static float toFloat(Object o, float def) {
        return o instanceof Number ? ((Number)o).floatValue() : def;
    }

    private static int toInt(Object o, int def) {
        return o instanceof Number ? ((Number)o).intValue() : def;
    }

    public static Object jsInvoke(String op, Object a0, Object a1, Object a2, Object a3, Object a4) {
        if (op == null) {
            return null;
        }
        Team team = a0 instanceof Team ? (Team)a0 : null;
        switch (op) {
            case "recordGround": {
                FerroTacticalGrid.recordGroundKillZone(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f), FerroTacticalGrid.toFloat(a3, 0.0f));
                return null;
            }
            case "recordAir": {
                FerroTacticalGrid.recordAirKillZone(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f), FerroTacticalGrid.toFloat(a3, 0.0f));
                return null;
            }
            case "setIntel": {
                FerroTacticalGrid.setSwarmIntel(team, FerroTacticalGrid.toInt(a1, 1), FerroTacticalGrid.toInt(a2, 1), FerroTacticalGrid.toInt(a3, 0));
                return null;
            }
            case "markTurret": {
                int mask = FerroTacticalGrid.toInt(a3, 3);
                FerroTacticalGrid.markTurretTelemetry(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f), (mask & 1) != 0, (mask & 2) != 0, FerroTacticalGrid.toFloat(a4, 1.4f));
                return null;
            }
            case "getRawGround": {
                return Float.valueOf(FerroTacticalGrid.getRawGroundRisk(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f)));
            }
            case "getRawAir": {
                return Float.valueOf(FerroTacticalGrid.getRawAirRisk(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f)));
            }
            case "sampleGround": {
                return Float.valueOf(FerroTacticalGrid.sampleGroundRisk(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f)));
            }
            case "sampleAir": {
                return Float.valueOf(FerroTacticalGrid.sampleAirRisk(team, FerroTacticalGrid.toFloat(a1, 0.0f), FerroTacticalGrid.toFloat(a2, 0.0f)));
            }
            case "getIntelFactor": {
                return Float.valueOf(FerroTacticalGrid.getIntelFactor(team));
            }
            case "canRetreat": {
                return FerroTacticalGrid.canRetreat(team);
            }
        }
        return null;
    }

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
            if (this.groundRisk == null || this.groundRisk.length != sz) {
                this.groundRisk = new float[sz];
            } else {
                Arrays.fill(this.groundRisk, 0.0f);
            }
            if (this.airRisk == null || this.airRisk.length != sz) {
                this.airRisk = new float[sz];
            } else {
                Arrays.fill(this.airRisk, 0.0f);
            }
            this.stage = 1;
            this.gen = 1;
            this.lidarCount = 0;
        }
    }
}

