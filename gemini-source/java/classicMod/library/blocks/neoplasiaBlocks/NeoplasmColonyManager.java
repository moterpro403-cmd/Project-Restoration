/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.Events
 *  arc.func.Cons
 *  arc.math.Angles
 *  arc.math.Mathf
 *  arc.math.geom.Point2
 *  arc.math.geom.Vec2
 *  arc.struct.IntFloatMap
 *  arc.struct.IntFloatMap$Entries
 *  arc.struct.IntFloatMap$Entry
 *  arc.struct.IntFloatMap$Keys
 *  arc.struct.IntSeq
 *  arc.struct.Seq
 *  arc.util.Log
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.core.World
 *  mindustry.entities.Units
 *  mindustry.game.EventType$BlockDestroyEvent
 *  mindustry.game.EventType$ClientLoadEvent
 *  mindustry.game.EventType$ResetEvent
 *  mindustry.game.EventType$SaveLoadEvent
 *  mindustry.game.EventType$UnitDestroyEvent
 *  mindustry.game.EventType$WorldLoadBeginEvent
 *  mindustry.game.EventType$WorldLoadEvent
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Call
 *  mindustry.gen.Groups
 *  mindustry.gen.Unit
 *  mindustry.graphics.Pal
 *  mindustry.io.SaveFileReader$CustomChunk
 *  mindustry.io.SaveVersion
 *  mindustry.type.UnitType
 *  mindustry.world.Tile
 *  mindustry.world.blocks.defense.turrets.Turret$TurretBuild
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.Events;
import arc.func.Cons;
import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Point2;
import arc.math.geom.Vec2;
import arc.struct.IntFloatMap;
import arc.struct.IntSeq;
import arc.struct.Seq;
import arc.util.Log;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RFx;
import classicMod.content.RUnitTypes;
import classicMod.content.RVars;
import classicMod.library.blocks.neoplasiaBlocks.CausticCarapace;
import classicMod.library.blocks.neoplasiaBlocks.CausticCord;
import classicMod.library.blocks.neoplasiaBlocks.CausticCrafter;
import classicMod.library.blocks.neoplasiaBlocks.CausticDrill;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.CausticSpawner;
import classicMod.library.blocks.neoplasiaBlocks.CausticSynapse;
import classicMod.library.blocks.neoplasiaBlocks.CausticTurret;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmOverlay;
import classicMod.library.unitType.MissileSmokeUnitType;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInput;
import java.io.DataInputStream;
import java.io.DataOutput;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import mindustry.Vars;
import mindustry.core.World;
import mindustry.entities.Units;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Call;
import mindustry.gen.Groups;
import mindustry.gen.Unit;
import mindustry.graphics.Pal;
import mindustry.io.SaveFileReader;
import mindustry.io.SaveVersion;
import mindustry.type.UnitType;
import mindustry.world.Tile;
import mindustry.world.blocks.defense.turrets.Turret;
import mindustry.world.meta.BlockFlag;

public class NeoplasmColonyManager {
    private static final int CELL_SHIFT = 1;
    private static final int THREAT_RADIUS_CELLS = 5;
    public static final float MAX_THREAT = 14.0f;
    public static final float CAUTERIZE_DURATION = 900.0f;
    private static final float ADRENAL_DURATION = 900.0f;
    private static final float ASSAULT_DURATION = 1320.0f;
    private static final float HEAL_HINT_TTL = 1200.0f;
    private static final int MAX_HEAL_HINTS = 48;
    private static final int MAX_CAUTERIZED = 512;
    private static final int SNAPSHOT_VERSION = 4;
    private static final int MAX_JS_BLOB_BYTES = 131072;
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
    private static volatile int gridW = 1;
    private static volatile int gridH = 1;
    private static final ColonyState[] teamStates = new ColonyState[256];
    private static final IntFloatMap cauterizedTiles = new IntFloatMap();
    private static volatile byte[] cauterizedCells = new byte[1];
    private static float lastDecayTime = 0.0f;
    private static float lastDecayRefreshTime = 0.0f;
    private static float lastNetSyncTime = -999.0f;
    private static volatile boolean chunkLoadedThisWorld = false;
    public static volatile Runnable jsPreSaveHook = null;
    public static volatile String jsSaveBlob = "";
    private static volatile String pendingJsLoadBlob = "";

    public static void setJsPreSaveHook(Runnable hook) {
        jsPreSaveHook = hook;
    }

    public static void setJsSaveBlob(String blob) {
        jsSaveBlob = blob != null ? blob : "";
    }

    public static String consumePendingJsLoadBlob() {
        String out = pendingJsLoadBlob;
        pendingJsLoadBlob = "";
        return out;
    }

    public static boolean hasPendingJsLoadBlob() {
        return pendingJsLoadBlob != null && !pendingJsLoadBlob.isEmpty();
    }

    public static int getGridW() {
        return gridW;
    }

    public static int getGridH() {
        return gridH;
    }

    public static int getCellShift() {
        return 1;
    }

    public static IntFloatMap getCauterizedTiles() {
        return cauterizedTiles;
    }

    public static void forEachActiveColony(Cons<ColonyState> cons) {
        for (int i = 0; i < teamStates.length; ++i) {
            ColonyState s = teamStates[i];
            if (s == null || s.totalOrgans <= 0 && s.hearts <= 0) continue;
            cons.get((Object)s);
        }
    }

    public static ColonyState getPrimaryTrackedColony() {
        ColonyState own;
        Team playerTeam;
        Team team = Vars.player != null && Vars.player.team() != null ? Vars.player.team() : (playerTeam = Vars.state != null && Vars.state.rules != null ? Vars.state.rules.defaultTeam : null);
        if (playerTeam != null && playerTeam.id >= 0 && playerTeam.id < teamStates.length && (own = teamStates[playerTeam.id]) != null && (own.hearts > 0 || own.totalOrgans > 0)) {
            return own;
        }
        ColonyState best = null;
        for (int i = 0; i < teamStates.length; ++i) {
            ColonyState s = teamStates[i];
            if (s == null || s.hearts <= 0 && s.totalOrgans <= 0 || best != null && s.totalOrgans <= best.totalOrgans) continue;
            best = s;
        }
        return best;
    }

    private static String bundleText(String key, String fallback, Object ... args) {
        if (Core.bundle != null && Core.bundle.has(key)) {
            return args.length == 0 ? Core.bundle.get(key) : Core.bundle.format(key, args);
        }
        String out = fallback;
        for (int i = 0; i < args.length; ++i) {
            out = out.replace("{" + i + "}", String.valueOf(args[i]));
        }
        return out;
    }

    public static void init() {
        if (initialized) {
            return;
        }
        initialized = true;
        Events.on(EventType.ResetEvent.class, e -> {
            chunkLoadedThisWorld = false;
            NeoplasmColonyManager.resetWorld();
        });
        Events.on(EventType.WorldLoadBeginEvent.class, e -> {
            chunkLoadedThisWorld = false;
            NeoplasmColonyManager.resetWorld();
        });
        Events.on(EventType.WorldLoadEvent.class, e -> {
            if (chunkLoadedThisWorld) {
                chunkLoadedThisWorld = false;
                NeoplasmColonyManager.onPostChunkRestore();
            } else {
                NeoplasmColonyManager.resetWorld();
            }
        });
        Events.on(EventType.SaveLoadEvent.class, e -> {
            if (chunkLoadedThisWorld) {
                chunkLoadedThisWorld = false;
                NeoplasmColonyManager.onPostChunkRestore();
            }
        });
        SaveVersion.addCustomChunk((String)CHUNK_NAME, (SaveFileReader.CustomChunk)new SaveFileReader.CustomChunk(){

            public void write(DataOutput stream) throws IOException {
                NeoplasmColonyManager.writeSnapshot(stream);
            }

            public void read(DataInput stream) throws IOException {
                NeoplasmColonyManager.readSnapshot(stream);
                chunkLoadedThisWorld = true;
            }

            public boolean shouldWrite() {
                if (cauterizedTiles.size > 0) {
                    return true;
                }
                for (int i = 0; i < teamStates.length; ++i) {
                    ColonyState s = teamStates[i];
                    if (s == null || s.totalOrgans <= 0 && s.hearts <= 0 && s.stage <= 1 && !NeoplasmColonyManager.hasAnyThreat(s)) continue;
                    return true;
                }
                if (jsPreSaveHook != null) {
                    try {
                        jsPreSaveHook.run();
                    }
                    catch (Throwable throwable) {
                        // empty catch block
                    }
                }
                return jsSaveBlob != null && !jsSaveBlob.isEmpty();
            }

            public boolean writeNet() {
                return true;
            }
        });
        Events.on(EventType.ClientLoadEvent.class, e -> {
            if (Vars.netClient != null) {
                Vars.netClient.addBinaryPacketHandler(NET_PACKET, data -> {
                    if (data == null || ((byte[])data).length == 0) {
                        return;
                    }
                    try (DataInputStream in = new DataInputStream(new ByteArrayInputStream((byte[])data));){
                        NeoplasmColonyManager.readSnapshot(in);
                    }
                    catch (Throwable err) {
                        Log.err((String)"Failed to apply neoplasm-sync packet", (Throwable)err);
                    }
                });
            }
        });
        Events.on(EventType.UnitDestroyEvent.class, e -> {
            Unit u = e.unit;
            if (u == null || u.team == null) {
                return;
            }
            if (NeoplasmColonyManager.isNeoplasmTeam(u.team)) {
                int radCells;
                boolean isNonCombat;
                String unm;
                String string = unm = u.type != null && u.type.name != null ? u.type.name : "";
                if (unm.startsWith("restored-mind-ferro-")) {
                    return;
                }
                ColonyState state = NeoplasmColonyManager.get(u.team);
                boolean isLarva = unm.equals("restored-mind-neoplasm-larva");
                boolean isScav = unm.equals("restored-mind-spore-scavenger");
                boolean bl = isNonCombat = isLarva || isScav || u.type == RUnitTypes.blob || u.type == RUnitTypes.matte;
                float weight = isLarva ? 0.35f : (isScav ? 0.9f : (u.type == RUnitTypes.blob ? 1.6f : (u.type == RUnitTypes.matte ? 2.0f : Mathf.clamp((float)(1.25f + u.maxHealth / 1200.0f), (float)1.35f, (float)5.2f))));
                int n = radCells = weight >= 3.8f ? 6 : 5;
                if (u.isFlying()) {
                    NeoplasmColonyManager.addAirThreat(u.team, u.x, u.y, weight, radCells);
                    if (state != null && !isNonCombat) {
                        float loss = Mathf.clamp((float)(0.8f + u.maxHealth / 1200.0f), (float)0.9f, (float)2.5f);
                        state.recentAirLosses = Math.min(30.0f, state.recentAirLosses + loss);
                    }
                } else {
                    NeoplasmColonyManager.addGroundThreat(u.team, u.x, u.y, weight, radCells);
                    if (state != null && !isNonCombat) {
                        float loss = Mathf.clamp((float)(0.8f + u.maxHealth / 1200.0f), (float)0.9f, (float)2.5f);
                        state.recentGroundLosses = Math.min(30.0f, state.recentGroundLosses + loss);
                    }
                }
                if (state != null && !isNonCombat && Units.findEnemyTile((Team)u.team, (float)u.x, (float)u.y, (float)140.0f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null) {
                    state.recentTurretLosses = Math.min(25.0f, state.recentTurretLosses + 1.35f);
                }
                NeoplasmColonyManager.chargeAdrenal(u.team, (isNonCombat ? 0.015f : 0.045f) * NeoplasmSettings.difficultyAdrenalMult());
            }
        });
        Events.on(EventType.BlockDestroyEvent.class, e -> {
            NeoplasmBlock.NeoplasmBuilding nb;
            Tile tile = e.tile;
            if (tile == null || tile.build == null) {
                return;
            }
            Building patt25514$temp = tile.build;
            if (patt25514$temp instanceof NeoplasmBlock.NeoplasmBuilding && !(nb = (NeoplasmBlock.NeoplasmBuilding)patt25514$temp).deathImminent()) {
                Team team = nb.team;
                float amt = nb instanceof CausticHeart.HeartBuilding ? 5.5f : 1.8f;
                NeoplasmColonyManager.addGroundThreat(team, tile.worldx(), tile.worldy(), amt);
                NeoplasmColonyManager.chargeAdrenal(team, (nb instanceof CausticHeart.HeartBuilding ? 0.35f : 0.025f) * NeoplasmSettings.difficultyAdrenalMult());
                if (nb instanceof CausticCord.CordBuild) {
                    NeoplasmColonyManager.recordHealHint(team, tile);
                }
            }
        });
    }

    private static void onPostChunkRestore() {
        for (int i = 0; i < teamStates.length; ++i) {
            ColonyState s = teamStates[i];
            if (s == null) continue;
            s.syncFromTeam();
            if (!NeoplasmSettings.globalDeathAvoidance || !NeoplasmColonyManager.hasAnyThreat(s) || RVars.pathfinderCustom == null) continue;
            RVars.pathfinderCustom.markThreatDirty(s.team);
        }
    }

    private static boolean hasAnyThreat(ColonyState s) {
        if (s == null) {
            return false;
        }
        if (s.groundThreat != null) {
            for (float v : s.groundThreat) {
                if (!(v > 0.05f)) continue;
                return true;
            }
        }
        if (s.airThreat != null) {
            for (float v : s.airThreat) {
                if (!(v > 0.05f)) continue;
                return true;
            }
        }
        return false;
    }

    public static void resetWorld() {
        int w = Vars.world != null ? Vars.world.width() : 64;
        int h = Vars.world != null ? Vars.world.height() : 64;
        gridW = Math.max(1, w + 1 >> 1);
        gridH = Math.max(1, h + 1 >> 1);
        cauterizedTiles.clear();
        cauterizedCells = new byte[Math.max(1, gridW * gridH)];
        lastDecayTime = Time.time;
        lastDecayRefreshTime = Time.time;
        lastNetSyncTime = -999.0f;
        jsSaveBlob = "";
        pendingJsLoadBlob = "";
        for (int i = 0; i < teamStates.length; ++i) {
            if (teamStates[i] == null) continue;
            teamStates[i].resizeGrid(gridW, gridH);
            NeoplasmColonyManager.teamStates[i] = null;
        }
    }

    public static ColonyState get(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return null;
        }
        ColonyState state = teamStates[team.id];
        if (state == null) {
            NeoplasmColonyManager.ensureGridDimensions();
            NeoplasmColonyManager.teamStates[team.id] = state = new ColonyState(team);
        }
        return state;
    }

    private static void ensureGridDimensions() {
        if (Vars.world == null) {
            return;
        }
        int expectedW = Math.max(1, Vars.world.width() + 1 >> 1);
        int expectedH = Math.max(1, Vars.world.height() + 1 >> 1);
        if (expectedW != gridW || expectedH != gridH) {
            gridW = expectedW;
            gridH = expectedH;
            cauterizedCells = new byte[Math.max(1, gridW * gridH)];
            NeoplasmColonyManager.rebuildCauterizedCells();
        }
    }

    public static boolean isNeoplasmTeam(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return false;
        }
        ColonyState state = teamStates[team.id];
        return state != null && state.totalOrgans > 0;
    }

    public static boolean isFerroTeam(Team team) {
        if (team == null || Vars.indexer == null) {
            return false;
        }
        Seq cores = Vars.indexer.getFlagged(team, BlockFlag.core);
        if (cores == null) {
            return false;
        }
        for (int i = 0; i < cores.size; ++i) {
            Building b = (Building)cores.get(i);
            if (b == null || b.dead || b.block == null || !"restored-mind-ferro-nexus".equals(b.block.name)) continue;
            return true;
        }
        return false;
    }

    public static void tickColony(Team team, CausticHeart.HeartBuilding caller) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null) {
            return;
        }
        float now = Time.time;
        if (now - state.lastSyncTime >= 90.0f) {
            float dt = Math.min(Math.max(now - state.lastSyncTime, 0.0f), 180.0f);
            state.lastSyncTime = now;
            state.syncFromTeam();
            if (!Vars.net.client()) {
                if (state.adrenalTime > 0.0f) {
                    state.adrenalTime = Math.max(0.0f, state.adrenalTime - dt);
                } else {
                    float passiveRate = (state.stage >= 2 ? 2.2E-4f * (float)state.stage : 9.0E-5f) * NeoplasmSettings.difficultyAdrenalMult();
                    state.adrenalCharge = Math.min(1.0f, state.adrenalCharge + dt * passiveRate);
                    if (state.adrenalCharge >= 1.0f && (state.spawners > 0 || state.drills > 0)) {
                        NeoplasmColonyManager.triggerAdrenalSurge(team, caller);
                    }
                }
                if (state.assaultTime > 0.0f) {
                    state.assaultTime = Math.max(0.0f, state.assaultTime - dt);
                } else if (NeoplasmSettings.coordinatedAssaults && state.waveDirective == 0 && state.combatUnits >= state.rallyThreshold()) {
                    NeoplasmColonyManager.launchAssaultWave(team, caller);
                }
            }
            if (state.healHints.size > 0) {
                IntFloatMap.Keys keys = state.healHints.keys();
                IntSeq expired = null;
                while (keys.hasNext) {
                    int k = keys.next();
                    if (!(state.healHints.get(k, 0.0f) <= now)) continue;
                    if (expired == null) {
                        expired = new IntSeq();
                    }
                    expired.add(k);
                }
                if (expired != null) {
                    for (int i = 0; i < expired.size; ++i) {
                        state.healHints.remove(expired.get(i), 0.0f);
                    }
                }
            }
        }
        if (now - lastDecayTime >= 60.0f) {
            boolean triggerDecayRefresh;
            lastDecayTime = now;
            boolean bl = triggerDecayRefresh = now - lastDecayRefreshTime >= 360.0f;
            if (triggerDecayRefresh) {
                lastDecayRefreshTime = now;
            }
            for (int t = 0; t < teamStates.length; ++t) {
                ColonyState c = teamStates[t];
                if (c == null) continue;
                boolean groundDecayed = NeoplasmColonyManager.decayArray(c.groundThreat);
                NeoplasmColonyManager.decayArray(c.airThreat);
                c.recentGroundLosses = c.recentGroundLosses > 0.05f ? c.recentGroundLosses * 0.94f : 0.0f;
                c.recentAirLosses = c.recentAirLosses > 0.05f ? c.recentAirLosses * 0.94f : 0.0f;
                c.recentWaterHits = c.recentWaterHits > 0.05f ? c.recentWaterHits * 0.94f : 0.0f;
                c.recentThermalHits = c.recentThermalHits > 0.05f ? c.recentThermalHits * 0.94f : 0.0f;
                float f = c.recentTurretLosses = c.recentTurretLosses > 0.05f ? c.recentTurretLosses * 0.94f : 0.0f;
                if (!triggerDecayRefresh || !groundDecayed || !NeoplasmSettings.globalDeathAvoidance || RVars.pathfinderCustom == null) continue;
                RVars.pathfinderCustom.markThreatDirty(c.team);
            }
            NeoplasmColonyManager.pruneCauterizedTiles(now);
        }
        if (Vars.net != null && Vars.net.server() && now - lastNetSyncTime >= 150.0f) {
            lastNetSyncTime = now;
            NeoplasmColonyManager.broadcastNetSync();
        }
    }

    private static void broadcastNetSync() {
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream(512);
            try (DataOutputStream out = new DataOutputStream(baos);){
                NeoplasmColonyManager.writeSnapshot(out, false);
            }
            Call.clientBinaryPacketUnreliable((String)NET_PACKET, (byte[])baos.toByteArray());
        }
        catch (Throwable err) {
            Log.err((String)"Failed to broadcast neoplasm-sync snapshot", (Throwable)err);
        }
    }

    private static boolean decayArray(float[] arr) {
        if (arr == null) {
            return false;
        }
        boolean changed = false;
        for (int i = 0; i < arr.length; ++i) {
            float v = arr[i];
            if (v > 0.03f) {
                arr[i] = v * (v >= 3.0f ? 0.986f : 0.965f);
                changed = true;
                continue;
            }
            if (v == 0.0f) continue;
            arr[i] = 0.0f;
            changed = true;
        }
        return changed;
    }

    public static void triggerAdrenalSurge(Team team, CausticHeart.HeartBuilding origin) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null) {
            return;
        }
        state.adrenalCharge = 0.0f;
        state.adrenalTime = 900.0f;
        state.assaultTime = Math.max(state.assaultTime, 1320.0f);
        if (origin != null) {
            RFx.adrenalPulse.at(origin.x, origin.y);
        }
        NeoplasmOverlay.notifyEvent(team, NeoplasmColonyManager.bundleText("alert.neoplasm-adrenal", "Neoplasm Adrenal Surge detected! Heartbeat & brood aggression spiking!", new Object[0]), true);
    }

    public static void launchAssaultWave(Team team, CausticHeart.HeartBuilding origin) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null) {
            return;
        }
        state.assaultTime = 1320.0f;
        if (origin != null) {
            RFx.sporeHatch.at(origin.x, origin.y, Pal.neoplasm1);
        }
        NeoplasmOverlay.notifyEvent(team, NeoplasmColonyManager.bundleText("alert.neoplasm-assault", "Neoplasm coordinated assault wave advancing ({0} hostiles)!", Math.max(state.combatUnits, state.rallyThreshold())), false);
    }

    public static void chargeAdrenal(Team team, float amount) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null || state.isAdrenalActive()) {
            return;
        }
        state.adrenalCharge = Mathf.clamp((float)(state.adrenalCharge + amount));
    }

    public static void recordWaterHit(Team team, float amount) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null || amount <= 0.0f) {
            return;
        }
        state.recentWaterHits = Math.min(25.0f, state.recentWaterHits + amount);
    }

    public static void recordThermalHit(Team team, float amount) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null || amount <= 0.0f) {
            return;
        }
        state.recentThermalHits = Math.min(25.0f, state.recentThermalHits + amount);
    }

    public static void onHeartDeathThroe(Team team, float x, float y) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null) {
            return;
        }
        NeoplasmColonyManager.chargeAdrenal(team, 0.5f * NeoplasmSettings.difficultyAdrenalMult());
        state.assaultTime = Math.max(state.assaultTime, 990.0f);
        RFx.heartDeathThroe.at(x, y);
        NeoplasmOverlay.notifyEvent(team, NeoplasmColonyManager.bundleText("alert.neoplasm-heart-throe", "Cardius Heart ruptured! Surviving colony surging in death-throe frenzy!", new Object[0]), true);
    }

    public static boolean isAdrenalActive(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return false;
        }
        ColonyState state = teamStates[team.id];
        return state != null && state.isAdrenalActive();
    }

    public static boolean isAssaulting(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return true;
        }
        ColonyState state = teamStates[team.id];
        return state == null || state.isAssaultActive();
    }

    public static boolean getRallyPoint(Team team, Vec2 out) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return false;
        }
        ColonyState state = teamStates[team.id];
        if (state == null || state.rallyX < 0.0f) {
            return false;
        }
        out.set(state.rallyX, state.rallyY);
        return true;
    }

    public static int getEffectiveStrain(Team team) {
        return Mathf.clamp((int)NeoplasmSettings.strain, (int)0, (int)3);
    }

    public static String getStrainLabel(int strain) {
        switch (strain) {
            case 1: {
                return NeoplasmColonyManager.bundleText("setting.neoplasm.strain.swarm", "Mycelial Swarm", new Object[0]);
            }
            case 2: {
                return NeoplasmColonyManager.bundleText("setting.neoplasm.strain.chitin", "Armored Chitin", new Object[0]);
            }
            case 3: {
                return NeoplasmColonyManager.bundleText("setting.neoplasm.strain.plague", "Spore Plague", new Object[0]);
            }
        }
        return NeoplasmColonyManager.bundleText("setting.neoplasm.strain.adaptive", "Adaptive", new Object[0]);
    }

    public static int getAdaptationMode(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0;
        }
        ColonyState state = teamStates[team.id];
        if (state == null) {
            return 0;
        }
        if (state.broodFocus == 1) {
            return 2;
        }
        if (state.broodFocus == 2) {
            return 1;
        }
        if (state.broodFocus == 3) {
            return 3;
        }
        if (state.recentThermalHits >= 6.0f && state.recentThermalHits >= state.recentWaterHits) {
            return 5;
        }
        if (state.recentWaterHits >= 6.0f) {
            return 4;
        }
        if (state.recentTurretLosses >= 4.5f) {
            return 3;
        }
        if (state.recentGroundLosses >= state.recentAirLosses + 2.5f) {
            return 1;
        }
        if (state.recentAirLosses >= state.recentGroundLosses + 2.5f) {
            return 2;
        }
        return 0;
    }

    public static String getAdaptationLabel(int adapt) {
        switch (adapt) {
            case 1: {
                return NeoplasmColonyManager.bundleText("hud.neoplasm.adapt.air", "Air Pivot", new Object[0]);
            }
            case 2: {
                return NeoplasmColonyManager.bundleText("hud.neoplasm.adapt.siege", "Ground Siege", new Object[0]);
            }
            case 3: {
                return NeoplasmColonyManager.bundleText("hud.neoplasm.adapt.turret", "Anti-Turret", new Object[0]);
            }
            case 4: {
                return NeoplasmColonyManager.bundleText("hud.neoplasm.adapt.water", "Anti-Water", new Object[0]);
            }
            case 5: {
                return NeoplasmColonyManager.bundleText("hud.neoplasm.adapt.fire", "Anti-Fire", new Object[0]);
            }
        }
        return NeoplasmColonyManager.bundleText("hud.neoplasm.adapt.balanced", "Balanced", new Object[0]);
    }

    public static int getCounterBias(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0;
        }
        ColonyState state = teamStates[team.id];
        if (state == null) {
            return 0;
        }
        if (state.broodFocus == 2) {
            return 1;
        }
        if (state.broodFocus == 1) {
            return -1;
        }
        if (state.recentGroundLosses >= state.recentAirLosses + 2.5f) {
            return 1;
        }
        if (state.recentAirLosses >= state.recentGroundLosses + 2.5f) {
            return -1;
        }
        return 0;
    }

    public static int getStage(Team team) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 1;
        }
        ColonyState state = teamStates[team.id];
        return state != null ? state.stage : 1;
    }

    private static void stampRadialThreat(float[] grid, float worldX, float worldY, float amount, int radiusCells) {
        if (grid == null || amount <= 0.0f) {
            return;
        }
        int cx = World.toTile((float)worldX) >> 1;
        int cy = World.toTile((float)worldY) >> 1;
        int r = Mathf.clamp((int)radiusCells, (int)2, (int)8);
        float maxDist = (float)r + 0.5f;
        for (int dy = -r; dy <= r; ++dy) {
            int ny = cy + dy;
            if (ny < 0 || ny >= gridH) continue;
            int rowOff = ny * gridW;
            for (int dx = -r; dx <= r; ++dx) {
                float falloff;
                float add;
                int idx;
                float dist;
                int nx = cx + dx;
                if (nx < 0 || nx >= gridW || (dist = Mathf.len((float)dx, (float)dy)) > maxDist || (idx = nx + rowOff) < 0 || idx >= grid.length || !((add = amount * (falloff = 1.0f - dist / maxDist) * falloff) > 0.02f)) continue;
                grid[idx] = Math.min(14.0f, grid[idx] + add);
            }
        }
    }

    public static void addGroundThreat(Team team, float worldX, float worldY, float amount) {
        NeoplasmColonyManager.addGroundThreat(team, worldX, worldY, amount, 5);
    }

    public static void addGroundThreat(Team team, float worldX, float worldY, float amount, int radiusCells) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null || amount <= 0.0f) {
            return;
        }
        NeoplasmColonyManager.stampRadialThreat(state.groundThreat, worldX, worldY, amount, radiusCells);
        if (NeoplasmSettings.globalDeathAvoidance && amount >= 1.5f && RVars.pathfinderCustom != null) {
            RVars.pathfinderCustom.markThreatDirty(team);
        }
    }

    public static void addAirThreat(Team team, float worldX, float worldY, float amount) {
        NeoplasmColonyManager.addAirThreat(team, worldX, worldY, amount, 5);
    }

    public static void addAirThreat(Team team, float worldX, float worldY, float amount, int radiusCells) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null || amount <= 0.0f) {
            return;
        }
        NeoplasmColonyManager.stampRadialThreat(state.airThreat, worldX, worldY, amount, radiusCells);
    }

    public static Object jsInvoke(String op, Object a0, Object a1, Object a2, Object a3, Object a4) {
        if (op == null) {
            return null;
        }
        try {
            if ("addGroundThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number && a3 instanceof Number) {
                float wx = ((Number)a1).floatValue();
                float wy = ((Number)a2).floatValue();
                float amt = ((Number)a3).floatValue();
                if (a4 instanceof Number) {
                    NeoplasmColonyManager.addGroundThreat((Team)a0, wx, wy, amt, ((Number)a4).intValue());
                } else {
                    NeoplasmColonyManager.addGroundThreat((Team)a0, wx, wy, amt);
                }
                return null;
            }
            if ("addAirThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number && a3 instanceof Number) {
                float wx = ((Number)a1).floatValue();
                float wy = ((Number)a2).floatValue();
                float amt = ((Number)a3).floatValue();
                if (a4 instanceof Number) {
                    NeoplasmColonyManager.addAirThreat((Team)a0, wx, wy, amt, ((Number)a4).intValue());
                } else {
                    NeoplasmColonyManager.addAirThreat((Team)a0, wx, wy, amt);
                }
                return null;
            }
            if ("chargeAdrenal".equals(op) && a0 instanceof Team && a1 instanceof Number) {
                NeoplasmColonyManager.chargeAdrenal((Team)a0, ((Number)a1).floatValue());
                return null;
            }
            if ("cauterizeTile".equals(op) && a0 instanceof Number && a1 instanceof Number && a2 instanceof Number) {
                NeoplasmColonyManager.cauterizeTile(((Number)a0).intValue(), ((Number)a1).intValue(), ((Number)a2).floatValue());
                return null;
            }
            if ("getGroundThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number) {
                return Float.valueOf(NeoplasmColonyManager.getGroundThreat((Team)a0, ((Number)a1).intValue(), ((Number)a2).intValue()));
            }
            if ("getAirThreat".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number) {
                return Float.valueOf(NeoplasmColonyManager.getAirThreat((Team)a0, ((Number)a1).intValue(), ((Number)a2).intValue()));
            }
            if ("setRallyPhase".equals(op) && a0 instanceof Team) {
                ColonyState st = NeoplasmColonyManager.get((Team)a0);
                if (st != null) {
                    String string = st.rallyPhase = a1 != null ? String.valueOf(a1) : "";
                    if (a2 instanceof Number) {
                        st.rallyMustered = Math.max(0, ((Number)a2).intValue());
                    }
                    if (a3 instanceof Number) {
                        st.rallyTargetSize = Math.max(0, ((Number)a3).intValue());
                    }
                }
                return null;
            }
            if ("setIntelAlert".equals(op) && a0 instanceof Team) {
                ColonyState st = NeoplasmColonyManager.get((Team)a0);
                if (st != null) {
                    String s = a1 != null ? String.valueOf(a1) : "";
                    st.intelAlertLine = s.length() > 140 ? s.substring(0, 140) : s;
                }
                return null;
            }
            if ("setSanctuary".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number) {
                ColonyState st = NeoplasmColonyManager.get((Team)a0);
                if (st != null) {
                    st.sanctX = ((Number)a1).floatValue();
                    st.sanctY = ((Number)a2).floatValue();
                }
                return null;
            }
            if ("setBreach".equals(op) && a0 instanceof Team && a1 instanceof Number && a2 instanceof Number && a3 instanceof Number) {
                ColonyState st = NeoplasmColonyManager.get((Team)a0);
                if (st != null) {
                    st.breachX = ((Number)a1).floatValue();
                    st.breachY = ((Number)a2).floatValue();
                    st.breachExpire = ((Number)a3).floatValue();
                }
                return null;
            }
        }
        catch (Throwable throwable) {
            // empty catch block
        }
        return null;
    }

    public static void addThreat(Team team, float worldX, float worldY, float amount) {
        NeoplasmColonyManager.addGroundThreat(team, worldX, worldY, amount);
    }

    public static float getGroundThreat(Team team, int tileX, int tileY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0.0f;
        }
        return NeoplasmColonyManager.sampleGrid(teamStates[team.id] != null ? NeoplasmColonyManager.teamStates[team.id].groundThreat : null, tileX, tileY);
    }

    public static float getAirThreat(Team team, int tileX, int tileY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0.0f;
        }
        return NeoplasmColonyManager.sampleGrid(teamStates[team.id] != null ? NeoplasmColonyManager.teamStates[team.id].airThreat : null, tileX, tileY);
    }

    public static float sampleGroundThreatSmooth(Team team, float worldX, float worldY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0.0f;
        }
        ColonyState state = teamStates[team.id];
        return state != null ? NeoplasmColonyManager.sampleGridSmooth(state.groundThreat, worldX, worldY) : 0.0f;
    }

    public static float sampleAirThreatSmooth(Team team, float worldX, float worldY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0.0f;
        }
        ColonyState state = teamStates[team.id];
        return state != null ? NeoplasmColonyManager.sampleGridSmooth(state.airThreat, worldX, worldY) : 0.0f;
    }

    public static float getThreat(Team team, int tileX, int tileY) {
        if (team == null || team.id < 0 || team.id >= teamStates.length) {
            return 0.0f;
        }
        ColonyState state = teamStates[team.id];
        if (state == null) {
            return 0.0f;
        }
        return Math.max(NeoplasmColonyManager.sampleGrid(state.groundThreat, tileX, tileY), NeoplasmColonyManager.sampleGrid(state.airThreat, tileX, tileY));
    }

    public static float getThreat(Team team, Tile tile) {
        return tile != null ? NeoplasmColonyManager.getThreat(team, tile.x, tile.y) : 0.0f;
    }

    public static float getGroundThreat(Team team, Tile tile) {
        return tile != null ? NeoplasmColonyManager.getGroundThreat(team, tile.x, tile.y) : 0.0f;
    }

    private static float sampleGrid(float[] grid, int tileX, int tileY) {
        if (grid == null) {
            return 0.0f;
        }
        int cx = tileX >> 1;
        int cy = tileY >> 1;
        int w = gridW;
        int h = gridH;
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) {
            return 0.0f;
        }
        int idx = cx + cy * w;
        return idx >= 0 && idx < grid.length ? grid[idx] : 0.0f;
    }

    private static float sampleGridSmooth(float[] grid, float worldX, float worldY) {
        if (grid == null || Vars.world == null) {
            return 0.0f;
        }
        int maxTX = Math.max(0, Vars.world.width() - 1);
        int maxTY = Math.max(0, Vars.world.height() - 1);
        int tx = Mathf.clamp((int)((int)(worldX / 8.0f)), (int)0, (int)maxTX);
        int ty = Mathf.clamp((int)((int)(worldY / 8.0f)), (int)0, (int)maxTY);
        float c = NeoplasmColonyManager.sampleGrid(grid, tx, ty);
        float n = NeoplasmColonyManager.sampleGrid(grid, tx, Math.min(maxTY, ty + 2));
        float s = NeoplasmColonyManager.sampleGrid(grid, tx, Math.max(0, ty - 2));
        float e = NeoplasmColonyManager.sampleGrid(grid, Math.min(maxTX, tx + 2), ty);
        float w = NeoplasmColonyManager.sampleGrid(grid, Math.max(0, tx - 2), ty);
        return c * 0.48f + (n + s + e + w) * 0.13f;
    }

    public static int getGlobalFlowPenalty(int teamId, int tileX, int tileY, boolean isCord) {
        float t;
        ColonyState state;
        int penalty = 0;
        if (isCord && NeoplasmSettings.elementalCounterplay) {
            int idx;
            byte[] cells = cauterizedCells;
            int w = gridW;
            int h = gridH;
            int cx = tileX >> 1;
            int cy = tileY >> 1;
            if (cells != null && cx >= 0 && cy >= 0 && cx < w && cy < h && (idx = cx + cy * w) >= 0 && idx < cells.length && cells[idx] > 0) {
                penalty += 28;
            }
        }
        if (NeoplasmSettings.globalDeathAvoidance && teamId >= 0 && teamId < teamStates.length && (state = teamStates[teamId]) != null && state.groundThreat != null && (t = NeoplasmColonyManager.sampleGrid(state.groundThreat, tileX, tileY)) > 0.15f) {
            if (t <= 2.5f) {
                penalty += Math.round(t * (isCord ? 5.0f : 7.0f));
            } else {
                float base = 2.5f * (isCord ? 5.0f : 7.0f);
                float extra = (t - 2.5f) * (isCord ? 12.0f : 24.0f);
                penalty += Math.min(isCord ? 95 : 210, Math.round(base + extra));
            }
        }
        return penalty;
    }

    public static void cauterizeTile(int tileX, int tileY, float durationTicks) {
        int packed;
        float existing;
        float expiry;
        if (!NeoplasmSettings.elementalCounterplay || durationTicks <= 0.0f) {
            return;
        }
        if (Vars.world != null && (tileX < 0 || tileY < 0 || tileX >= Vars.world.width() || tileY >= Vars.world.height())) {
            return;
        }
        NeoplasmColonyManager.ensureGridDimensions();
        if (NeoplasmColonyManager.cauterizedTiles.size >= 512) {
            NeoplasmColonyManager.pruneCauterizedTiles(Time.time);
            if (NeoplasmColonyManager.cauterizedTiles.size >= 512) {
                return;
            }
        }
        if ((expiry = Time.time + durationTicks) > (existing = cauterizedTiles.get(packed = Point2.pack((int)tileX, (int)tileY), 0.0f))) {
            int idx;
            cauterizedTiles.put(packed, expiry);
            int cx = tileX >> 1;
            int cy = tileY >> 1;
            byte[] cells = cauterizedCells;
            if (cells != null && cx >= 0 && cy >= 0 && cx < gridW && cy < gridH && (idx = cx + cy * gridW) >= 0 && idx < cells.length && cells[idx] < 120) {
                int n = idx;
                cells[n] = (byte)(cells[n] + 1);
            }
        }
    }

    public static void cauterizeRadius(int centerX, int centerY, int radius, float durationTicks) {
        if (!NeoplasmSettings.elementalCounterplay) {
            return;
        }
        for (int dy = -radius; dy <= radius; ++dy) {
            for (int dx = -radius; dx <= radius; ++dx) {
                NeoplasmColonyManager.cauterizeTile(centerX + dx, centerY + dy, durationTicks);
            }
        }
    }

    public static boolean isCauterized(Tile tile) {
        if (tile == null) {
            return false;
        }
        return NeoplasmColonyManager.isCauterized(tile.x, tile.y);
    }

    public static boolean isCauterized(int tileX, int tileY) {
        if (!NeoplasmSettings.elementalCounterplay || NeoplasmColonyManager.cauterizedTiles.size == 0) {
            return false;
        }
        float exp = cauterizedTiles.get(Point2.pack((int)tileX, (int)tileY), 0.0f);
        return exp > Time.time;
    }

    private static void pruneCauterizedTiles(float now) {
        if (NeoplasmColonyManager.cauterizedTiles.size == 0) {
            return;
        }
        IntSeq expired = null;
        IntFloatMap.Keys keys = cauterizedTiles.keys();
        while (keys.hasNext) {
            int k = keys.next();
            if (!(cauterizedTiles.get(k, 0.0f) <= now)) continue;
            if (expired == null) {
                expired = new IntSeq();
            }
            expired.add(k);
        }
        if (expired != null) {
            for (int i = 0; i < expired.size; ++i) {
                cauterizedTiles.remove(expired.get(i), 0.0f);
            }
            NeoplasmColonyManager.rebuildCauterizedCells();
        }
    }

    private static void rebuildCauterizedCells() {
        byte[] cells = cauterizedCells;
        int w = gridW;
        int h = gridH;
        if (cells == null || cells.length != Math.max(1, w * h)) {
            cauterizedCells = cells = new byte[Math.max(1, w * h)];
        } else {
            Arrays.fill(cells, (byte)0);
        }
        if (NeoplasmColonyManager.cauterizedTiles.size == 0) {
            return;
        }
        float now = Time.time;
        IntFloatMap.Entries entries = cauterizedTiles.entries();
        while (entries.hasNext) {
            int idx;
            IntFloatMap.Entry e = entries.next();
            if (e.value <= now) continue;
            int cx = Point2.x((int)e.key) >> 1;
            int cy = Point2.y((int)e.key) >> 1;
            if (cx < 0 || cy < 0 || cx >= w || cy >= h || (idx = cx + cy * w) < 0 || idx >= cells.length || cells[idx] >= 120) continue;
            int n = idx;
            cells[n] = (byte)(cells[n] + 1);
        }
    }

    public static void recordHealHint(Team team, Tile tile) {
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null || tile == null) {
            return;
        }
        if (state.healHints.size >= 48) {
            state.healHints.clear();
        }
        state.healHints.put(Point2.pack((int)tile.x, (int)tile.y), Time.time + 1200.0f);
    }

    public static boolean isHealHint(Team team, Tile tile) {
        if (team == null || tile == null || team.id < 0 || team.id >= teamStates.length) {
            return false;
        }
        ColonyState state = teamStates[team.id];
        if (state == null || state.healHints.size == 0) {
            return false;
        }
        float exp = state.healHints.get(Point2.pack((int)tile.x, (int)tile.y), 0.0f);
        return exp > Time.time;
    }

    public static void clearHealHint(Team team, Tile tile) {
        if (team == null || tile == null || team.id < 0 || team.id >= teamStates.length) {
            return;
        }
        ColonyState state = teamStates[team.id];
        if (state != null) {
            state.healHints.remove(Point2.pack((int)tile.x, (int)tile.y), 0.0f);
        }
    }

    public static void writeSnapshot(DataOutput out) throws IOException {
        NeoplasmColonyManager.writeSnapshot(out, true);
    }

    public static void writeSnapshot(DataOutput out, boolean includeJsBlob) throws IOException {
        ColonyState s;
        int i;
        float now = Time.time;
        out.writeInt(4);
        out.writeInt(gridW);
        out.writeInt(gridH);
        int activeTeams = 0;
        for (i = 0; i < teamStates.length; ++i) {
            s = teamStates[i];
            if (s == null || s.totalOrgans <= 0 && s.hearts <= 0 && s.stage <= 1 && !NeoplasmColonyManager.hasAnyThreat(s)) continue;
            ++activeTeams;
        }
        out.writeInt(activeTeams);
        for (i = 0; i < teamStates.length; ++i) {
            s = teamStates[i];
            if (s == null || s.totalOrgans <= 0 && s.hearts <= 0 && s.stage <= 1 && !NeoplasmColonyManager.hasAnyThreat(s)) continue;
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
            out.writeFloat(s.recentWaterHits);
            out.writeFloat(s.recentThermalHits);
            out.writeFloat(s.recentTurretLosses);
            out.writeBoolean(s.autoExpand);
            out.writeByte(s.waveDirective);
            out.writeByte(s.broodFocus);
            out.writeBoolean(s.customRally);
            out.writeByte(s.lastAnnouncedAdapt);
            NeoplasmColonyManager.writeBoundedString(out, s.evoSummaryLine, 256);
            NeoplasmColonyManager.writeBoundedString(out, s.evoTiersLine, 256);
            NeoplasmColonyManager.writeBoundedString(out, s.rallyPhase, 32);
            out.writeShort(Math.max(0, Math.min(Short.MAX_VALUE, s.rallyMustered)));
            out.writeShort(Math.max(0, Math.min(Short.MAX_VALUE, s.rallyTargetSize)));
            NeoplasmColonyManager.writeBoundedString(out, s.intelAlertLine, 256);
            NeoplasmColonyManager.writeSparseGrid(out, s.groundThreat);
            NeoplasmColonyManager.writeSparseGrid(out, s.airThreat);
            int hintCount = 0;
            IntFloatMap.Entries hk = s.healHints.entries();
            while (hk.hasNext) {
                if (!(hk.next().value > now)) continue;
                ++hintCount;
            }
            out.writeInt(hintCount);
            if (hintCount <= 0) continue;
            IntFloatMap.Entries he = s.healHints.entries();
            while (he.hasNext) {
                IntFloatMap.Entry entry = he.next();
                float rem = entry.value - now;
                if (!(rem > 0.0f)) continue;
                out.writeInt(entry.key);
                out.writeFloat(rem);
            }
        }
        int cautCount = 0;
        IntFloatMap.Entries ck = cauterizedTiles.entries();
        while (ck.hasNext) {
            if (!(ck.next().value > now)) continue;
            ++cautCount;
        }
        out.writeInt(cautCount);
        if (cautCount > 0) {
            IntFloatMap.Entries ce = cauterizedTiles.entries();
            while (ce.hasNext) {
                IntFloatMap.Entry entry = ce.next();
                float rem = entry.value - now;
                if (!(rem > 0.0f)) continue;
                out.writeInt(entry.key);
                out.writeFloat(rem);
            }
        }
        if (includeJsBlob) {
            String blob;
            if (jsPreSaveHook != null) {
                try {
                    jsPreSaveHook.run();
                }
                catch (Throwable ce) {
                    // empty catch block
                }
            }
            if ((blob = jsSaveBlob) != null && !blob.isEmpty()) {
                byte[] bytes = blob.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > 0 && bytes.length <= 131072) {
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
        byte[] bytes = s.getBytes(StandardCharsets.UTF_8);
        int len = Math.min(maxBytes, bytes.length);
        out.writeShort(len);
        if (len > 0) {
            out.write(bytes, 0, len);
        }
    }

    private static String readBoundedString(DataInput in, int maxBytes) throws IOException {
        int len = in.readUnsignedShort();
        if (len <= 0) {
            return "";
        }
        if (len > maxBytes) {
            NeoplasmColonyManager.skipBytesFully(in, len);
            return "";
        }
        byte[] buf = new byte[len];
        in.readFully(buf);
        return new String(buf, StandardCharsets.UTF_8);
    }

    private static void skipBytesFully(DataInput in, int len) throws IOException {
        int chunk;
        byte[] skipBuf = new byte[Math.min(len, 4096)];
        for (int rem = len; rem > 0; rem -= chunk) {
            chunk = Math.min(rem, skipBuf.length);
            in.readFully(skipBuf, 0, chunk);
        }
    }

    private static void writeSparseGrid(DataOutput out, float[] grid) throws IOException {
        int i;
        if (grid == null) {
            out.writeInt(0);
            return;
        }
        int count = 0;
        for (i = 0; i < grid.length; ++i) {
            if (!(grid[i] > 0.05f)) continue;
            ++count;
        }
        out.writeInt(count);
        for (i = 0; i < grid.length; ++i) {
            if (!(grid[i] > 0.05f)) continue;
            out.writeInt(i);
            out.writeFloat(grid[i]);
        }
    }

    public static void readSnapshot(DataInput in) throws IOException {
        int version = in.readInt();
        if (version < 1 || version > 4) {
            return;
        }
        int savedW = Math.max(1, in.readInt());
        int savedH = Math.max(1, in.readInt());
        gridW = savedW;
        gridH = savedH;
        int gridSize = Math.max(1, gridW * gridH);
        float now = Time.time;
        for (int i = 0; i < teamStates.length; ++i) {
            NeoplasmColonyManager.teamStates[i] = null;
        }
        cauterizedTiles.clear();
        int activeTeams = Math.max(0, Math.min(256, in.readInt()));
        for (int t = 0; t < activeTeams; ++t) {
            int teamId = in.readByte() & 0xFF;
            Team team = Team.get((int)teamId);
            ColonyState s = new ColonyState(team);
            s.stage = Mathf.clamp((int)in.readByte(), (int)1, (int)4);
            s.adrenalCharge = Mathf.clamp((float)in.readFloat());
            s.adrenalTime = Math.max(0.0f, in.readFloat());
            s.assaultTime = Math.max(0.0f, in.readFloat());
            s.recentGroundLosses = Math.max(0.0f, in.readFloat());
            s.recentAirLosses = Math.max(0.0f, in.readFloat());
            s.rallyX = in.readFloat();
            s.rallyY = in.readFloat();
            s.lastAnnouncedStage = Mathf.clamp((int)in.readByte(), (int)1, (int)4);
            s.lastAnnouncedBias = Mathf.clamp((int)in.readByte(), (int)-1, (int)1);
            if (version >= 2) {
                s.recentWaterHits = Math.max(0.0f, in.readFloat());
                s.recentThermalHits = Math.max(0.0f, in.readFloat());
                s.recentTurretLosses = Math.max(0.0f, in.readFloat());
                s.autoExpand = in.readBoolean();
                s.waveDirective = Mathf.clamp((int)in.readByte(), (int)0, (int)2);
                s.broodFocus = Mathf.clamp((int)in.readByte(), (int)0, (int)3);
                s.customRally = in.readBoolean();
                s.lastAnnouncedAdapt = Mathf.clamp((int)in.readByte(), (int)0, (int)5);
            }
            if (version >= 3) {
                s.evoSummaryLine = NeoplasmColonyManager.readBoundedString(in, 256);
                s.evoTiersLine = NeoplasmColonyManager.readBoundedString(in, 256);
            }
            if (version >= 4) {
                s.rallyPhase = NeoplasmColonyManager.readBoundedString(in, 32);
                s.rallyMustered = in.readUnsignedShort();
                s.rallyTargetSize = in.readUnsignedShort();
                s.intelAlertLine = NeoplasmColonyManager.readBoundedString(in, 256);
            }
            s.groundThreat = new float[gridSize];
            s.airThreat = new float[gridSize];
            NeoplasmColonyManager.readSparseGrid(in, s.groundThreat);
            NeoplasmColonyManager.readSparseGrid(in, s.airThreat);
            int hintCount = Math.max(0, Math.min(96, in.readInt()));
            for (int h = 0; h < hintCount; ++h) {
                int packed = in.readInt();
                float rem = in.readFloat();
                if (!(rem > 0.0f)) continue;
                s.healHints.put(packed, now + rem);
            }
            NeoplasmColonyManager.teamStates[teamId] = s;
            if (Vars.world == null || s.team.data() == null || s.team.data().buildings == null || s.team.data().buildings.size <= 0) continue;
            s.syncFromTeam();
        }
        int cautCount = Math.max(0, Math.min(1024, in.readInt()));
        for (int c = 0; c < cautCount; ++c) {
            int packed = in.readInt();
            float rem = in.readFloat();
            if (!(rem > 0.0f)) continue;
            cauterizedTiles.put(packed, now + rem);
        }
        NeoplasmColonyManager.rebuildCauterizedCells();
        lastDecayTime = now;
        if (version >= 3) {
            int blobLen = in.readInt();
            if (blobLen > 0 && blobLen <= 131072) {
                byte[] buf = new byte[blobLen];
                in.readFully(buf);
                pendingJsLoadBlob = new String(buf, StandardCharsets.UTF_8);
                chunkLoadedThisWorld = true;
            } else if (blobLen > 131072) {
                NeoplasmColonyManager.skipBytesFully(in, blobLen);
            }
        }
    }

    private static void readSparseGrid(DataInput in, float[] grid) throws IOException {
        int count = Math.max(0, in.readInt());
        for (int i = 0; i < count; ++i) {
            int idx = in.readInt();
            float val = in.readFloat();
            if (idx < 0 || idx >= grid.length || !(val > 0.0f)) continue;
            grid[idx] = Math.min(14.0f, val);
        }
    }

    public static boolean canSpawnUnit(Team team, UnitType type) {
        if (team == null || type == null || type.isBanned()) {
            return false;
        }
        ColonyState state = NeoplasmColonyManager.get(team);
        if (state == null) {
            return Units.canCreate((Team)team, (UnitType)type);
        }
        if (state.hearts <= 0 && type.useUnitCap && !Units.canCreate((Team)team, (UnitType)type)) {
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
        return team.data().unitCount < state.unitBudget();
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
        public float adrenalCharge = 0.0f;
        public float adrenalTime = 0.0f;
        public float assaultTime = 0.0f;
        public float lastSyncTime = -999.0f;
        public float recentGroundLosses = 0.0f;
        public float recentAirLosses = 0.0f;
        public float recentWaterHits = 0.0f;
        public float recentThermalHits = 0.0f;
        public float recentTurretLosses = 0.0f;
        public boolean autoExpand = true;
        public int waveDirective = 0;
        public int broodFocus = 0;
        public boolean customRally = false;
        public int lastAnnouncedStage = 1;
        public int lastAnnouncedBias = 0;
        public int lastAnnouncedAdapt = 0;
        public volatile String evoSummaryLine = "";
        public volatile String evoTiersLine = "";
        public volatile String rallyPhase = "";
        public volatile int rallyMustered = 0;
        public volatile int rallyTargetSize = 0;
        public volatile String intelAlertLine = "";
        public volatile float breachX = -1.0f;
        public volatile float breachY = -1.0f;
        public volatile float breachExpire = 0.0f;
        public volatile float airFlankX = -1.0f;
        public volatile float airFlankY = -1.0f;
        public volatile float airFlankEnemyX = -1.0f;
        public volatile float airFlankEnemyY = -1.0f;
        public volatile boolean airFlankActive = false;
        public volatile float sanctX = -1.0f;
        public volatile float sanctY = -1.0f;
        public float rallyX = -1.0f;
        public float rallyY = -1.0f;
        public final IntFloatMap healHints = new IntFloatMap();

        public ColonyState(Team team) {
            this.team = team;
            int sz = Math.max(1, gridW * gridH);
            this.groundThreat = new float[sz];
            this.airThreat = new float[sz];
        }

        public void resizeGrid(int w, int h) {
            int size = Math.max(1, w * h);
            if (this.groundThreat == null || this.groundThreat.length != size) {
                this.groundThreat = new float[size];
            } else {
                Arrays.fill(this.groundThreat, 0.0f);
            }
            if (this.airThreat == null || this.airThreat.length != size) {
                this.airThreat = new float[size];
            } else {
                Arrays.fill(this.airThreat, 0.0f);
            }
            this.healHints.clear();
            this.combatUnits = 0;
            this.totalOrgans = 0;
            this.cords = 0;
            this.carapaces = 0;
            this.synapses = 0;
            this.turrets = 0;
            this.spawners = 0;
            this.crafters = 0;
            this.drills = 0;
            this.hearts = 0;
            this.stage = 1;
            this.lastAnnouncedStage = 1;
            this.lastAnnouncedBias = 0;
            this.lastAnnouncedAdapt = 0;
            this.evoSummaryLine = "";
            this.evoTiersLine = "";
            this.rallyPhase = "";
            this.rallyMustered = 0;
            this.rallyTargetSize = 0;
            this.intelAlertLine = "";
            this.breachY = -1.0f;
            this.breachX = -1.0f;
            this.breachExpire = 0.0f;
            this.airFlankEnemyY = -1.0f;
            this.airFlankEnemyX = -1.0f;
            this.airFlankY = -1.0f;
            this.airFlankX = -1.0f;
            this.airFlankActive = false;
            this.sanctY = -1.0f;
            this.sanctX = -1.0f;
            this.adrenalCharge = 0.0f;
            this.adrenalTime = 0.0f;
            this.assaultTime = 0.0f;
            this.recentGroundLosses = 0.0f;
            this.recentAirLosses = 0.0f;
            this.recentWaterHits = 0.0f;
            this.recentThermalHits = 0.0f;
            this.recentTurretLosses = 0.0f;
            this.autoExpand = true;
            this.waveDirective = 0;
            this.broodFocus = 0;
            this.customRally = false;
            this.rallyY = -1.0f;
            this.rallyX = -1.0f;
            this.lastSyncTime = -999.0f;
        }

        public boolean isAdrenalActive() {
            return this.adrenalTime > 0.0f;
        }

        public boolean isAssaultActive() {
            if (this.waveDirective == 2) {
                return true;
            }
            if (this.waveDirective == 1) {
                return this.adrenalTime > 0.0f;
            }
            return !NeoplasmSettings.coordinatedAssaults || this.adrenalTime > 0.0f || this.assaultTime > 0.0f;
        }

        public int rallyThreshold() {
            return Math.max(4, 3 + this.stage * 2);
        }

        public int unitBudget() {
            int base = Mathf.clamp((int)(6 + this.hearts * 8 + this.spawners * 2), (int)10, (int)56);
            return Mathf.clamp((int)Math.round((float)base * NeoplasmSettings.unitBudgetScale * NeoplasmSettings.difficultyBudgetMult()), (int)8, (int)120);
        }

        public void syncFromTeam() {
            int adapt;
            Seq enemyCores;
            if (this.team == null || this.team.data() == null || this.team.data().buildings == null) {
                return;
            }
            int h = 0;
            int d = 0;
            int cr = 0;
            int sp = 0;
            int tu = 0;
            int sy = 0;
            int ca = 0;
            int co = 0;
            int all = 0;
            Building enemyCore = null;
            if (Vars.indexer != null && (enemyCores = Vars.indexer.getEnemy(this.team, BlockFlag.core)) != null && !enemyCores.isEmpty()) {
                enemyCore = (Building)enemyCores.first();
            }
            float bestRallyScore = Float.MAX_VALUE;
            float rx = -1.0f;
            float ry = -1.0f;
            float fallbackHeartX = -1.0f;
            float fallbackHeartY = -1.0f;
            float fallbackSynX = -1.0f;
            float fallbackSynY = -1.0f;
            Seq blds = this.team.data().buildings;
            for (int i = 0; i < blds.size; ++i) {
                Building b = (Building)blds.get(i);
                if (b == null || !b.isValid() || !(b instanceof NeoplasmBlock.NeoplasmBuilding)) continue;
                ++all;
                if (b instanceof CausticHeart.HeartBuilding) {
                    ++h;
                    if (!(fallbackHeartX < 0.0f)) continue;
                    fallbackHeartX = b.x;
                    fallbackHeartY = b.y;
                    continue;
                }
                if (b instanceof CausticDrill.CausticDrillBuild) {
                    ++d;
                    continue;
                }
                if (b instanceof CausticCrafter.CausticCrafterBuild) {
                    ++cr;
                    continue;
                }
                if (b instanceof CausticSpawner.CausticSpawnerBuild) {
                    ++sp;
                    if (enemyCore != null) {
                        float dst2 = Mathf.dst2((float)b.x, (float)b.y, (float)enemyCore.x, (float)enemyCore.y);
                        if (!(dst2 < bestRallyScore)) continue;
                        bestRallyScore = dst2;
                        rx = b.x;
                        ry = b.y;
                        continue;
                    }
                    if (!(rx < 0.0f)) continue;
                    rx = b.x;
                    ry = b.y;
                    continue;
                }
                if (b instanceof CausticTurret.CausticTurretBuild) {
                    ++tu;
                    continue;
                }
                if (b instanceof CausticSynapse.CausticSynapseBuild) {
                    ++sy;
                    if (!(fallbackSynX < 0.0f)) continue;
                    fallbackSynX = b.x;
                    fallbackSynY = b.y;
                    continue;
                }
                if (b instanceof CausticCarapace.CausticCarapaceBuild) {
                    ++ca;
                    continue;
                }
                if (!(b instanceof CausticCord.CordBuild)) continue;
                ++co;
            }
            this.hearts = h;
            this.drills = d;
            this.crafters = cr;
            this.spawners = sp;
            this.turrets = tu;
            this.synapses = sy;
            this.carapaces = ca;
            this.cords = co;
            this.totalOrgans = all;
            if (this.sanctX < 0.0f) {
                if (fallbackSynX >= 0.0f) {
                    this.sanctX = fallbackSynX;
                    this.sanctY = fallbackSynY;
                } else if (fallbackHeartX >= 0.0f) {
                    this.sanctX = fallbackHeartX;
                    this.sanctY = fallbackHeartY;
                }
            }
            int combat = 0;
            for (Unit u : Groups.unit) {
                if (u == null || !u.isValid() || u.team != this.team || u.type == RUnitTypes.blob || u.type == RUnitTypes.matte || u.type.name != null && (u.type.name.equals("restored-mind-neoplasm-larva") || u.type.name.equals("restored-mind-spore-scavenger")) || u.type.weapons.size <= 0 || u.type instanceof MissileSmokeUnitType) continue;
                ++combat;
            }
            this.combatUnits = combat;
            if (!this.customRally) {
                if (rx >= 0.0f) {
                    if (enemyCore != null) {
                        float ang = Mathf.angle((float)(enemyCore.x - rx), (float)(enemyCore.y - ry));
                        this.rallyX = Mathf.clamp((float)(rx + Angles.trnsx((float)ang, (float)80.0f)), (float)16.0f, (float)((float)Vars.world.unitWidth() - 16.0f));
                        this.rallyY = Mathf.clamp((float)(ry + Angles.trnsy((float)ang, (float)80.0f)), (float)16.0f, (float)((float)Vars.world.unitHeight() - 16.0f));
                    } else {
                        this.rallyX = rx;
                        this.rallyY = ry;
                    }
                } else if (fallbackHeartX >= 0.0f) {
                    this.rallyX = fallbackHeartX;
                    this.rallyY = fallbackHeartY;
                }
            }
            int newStage = 1;
            if (this.drills >= 2 && this.spawners >= 3 && this.crafters >= 1 && this.totalOrgans >= 100 || this.hearts >= 2 && this.drills >= 2 && this.spawners >= 3 && this.totalOrgans >= 115) {
                newStage = 2;
            }
            if (this.hearts >= 2 && this.crafters >= 2 && this.spawners >= 6 && this.drills >= 5 && this.totalOrgans >= 200 || this.hearts >= 3 && this.drills >= 4 && this.spawners >= 6 && this.totalOrgans >= 220) {
                newStage = 3;
            }
            if (this.hearts >= 3 && this.crafters >= 2 && this.spawners >= 9 && this.drills >= 8 && this.totalOrgans >= 340 || this.hearts >= 4 && this.spawners >= 10 && this.totalOrgans >= 400) {
                newStage = 4;
            }
            this.stage = Math.max(this.stage, newStage);
            if (this.hearts == 0) {
                this.stage = 1;
            }
            if (this.stage > this.lastAnnouncedStage && this.hearts > 0) {
                this.lastAnnouncedStage = this.stage;
                String stageMsg = this.stage == 2 ? "Neoplasm Colony entered Stage 2 (Skirmish & Light Industry) \u2014 T2 broods, bio-pumps & frontline defenses unlocked!" : (this.stage == 3 ? "Neoplasm Colony entered Stage 3 (Siege & Subterranean Warfare) \u2014 Bio-Aegis shields, artillery, rifts & drop-pods unlocked!" : "Neoplasm Colony reached Stage 4 (Apex Overdrive) \u2014 T5 Apex Bosses & overcharged shields unleashed!");
                NeoplasmOverlay.notifyEvent(this.team, stageMsg, true);
            }
            if ((adapt = NeoplasmColonyManager.getAdaptationMode(this.team)) != 0 && adapt != this.lastAnnouncedAdapt && this.hearts > 0 && this.broodFocus == 0) {
                this.lastAnnouncedAdapt = adapt;
                this.lastAnnouncedBias = NeoplasmColonyManager.getCounterBias(this.team);
                if (adapt == 5) {
                    NeoplasmOverlay.notifyEvent(this.team, NeoplasmColonyManager.bundleText("alert.neoplasm-adapt-fire", "Neoplasm adapting: mutating aerial broods to soar over thermal firebreaks!", new Object[0]), false);
                } else if (adapt == 4) {
                    NeoplasmOverlay.notifyEvent(this.team, NeoplasmColonyManager.bundleText("alert.neoplasm-adapt-water", "Neoplasm adapting: growing long-range Lancers & Synapses to outrange water defenses!", new Object[0]), false);
                } else if (adapt == 3) {
                    NeoplasmOverlay.notifyEvent(this.team, NeoplasmColonyManager.bundleText("alert.neoplasm-adapt-turret", "Neoplasm adapting: mutating siege breakers & Carapaces against turret walls!", new Object[0]), false);
                } else if (adapt == 1) {
                    NeoplasmOverlay.notifyEvent(this.team, NeoplasmColonyManager.bundleText("alert.neoplasm-adapt-air", "Neoplasm adapting: mutating aerial & anti-turret broods!", new Object[0]), false);
                } else if (adapt == 2) {
                    NeoplasmOverlay.notifyEvent(this.team, NeoplasmColonyManager.bundleText("alert.neoplasm-adapt-siege", "Neoplasm adapting: mutating armored ground siege broods!", new Object[0]), false);
                }
            }
        }
    }
}

