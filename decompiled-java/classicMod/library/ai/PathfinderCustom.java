/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.Events
 *  arc.func.Prov
 *  arc.math.Mathf
 *  arc.math.geom.Geometry
 *  arc.math.geom.Point2
 *  arc.math.geom.Position
 *  arc.struct.IntQueue
 *  arc.struct.IntSeq
 *  arc.struct.Seq
 *  arc.util.Log
 *  arc.util.Nullable
 *  arc.util.TaskQueue
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.ai.Pathfinder$PathCost
 *  mindustry.core.World
 *  mindustry.game.EventType$ResetEvent
 *  mindustry.game.EventType$TileChangeEvent
 *  mindustry.game.EventType$TilePreChangeEvent
 *  mindustry.game.EventType$WorldLoadEvent
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.PathTile
 *  mindustry.world.Tile
 *  mindustry.world.blocks.environment.Floor
 *  mindustry.world.blocks.storage.CoreBlock
 *  mindustry.world.meta.Attribute
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.ai;

import arc.Core;
import arc.Events;
import arc.func.Prov;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.math.geom.Position;
import arc.struct.IntQueue;
import arc.struct.IntSeq;
import arc.struct.Seq;
import arc.util.Log;
import arc.util.Nullable;
import arc.util.TaskQueue;
import arc.util.Time;
import classicMod.content.RVars;
import classicMod.library.DirectionalGenerator;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.CausticCord;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import java.util.Arrays;
import java.util.HashSet;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.core.World;
import mindustry.game.EventType;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.PathTile;
import mindustry.world.Tile;
import mindustry.world.blocks.environment.Floor;
import mindustry.world.blocks.storage.CoreBlock;
import mindustry.world.meta.Attribute;
import mindustry.world.meta.BlockFlag;

public class PathfinderCustom
implements Runnable {
    private static final long maxUpdate = Time.millisToNanos((long)8L);
    private static final int neverRefresh = Integer.MAX_VALUE;
    private static final int updateFPS = 60;
    private static final int updateInterval = 16;
    static int wwidth;
    static int wheight;
    static final int impassable = -1;
    public static final int fieldCore = 0;
    public static final int fieldVent = 1;
    public static final int fieldOres = 2;
    public static final Seq<Prov<Flowfield>> fieldTypes;
    public static final int costGround = 0;
    public static final int costLegs = 1;
    public static final int costNaval = 2;
    public static final int costNeoplasm = 3;
    public static final int costNone = 4;
    public static final int costHover = 5;
    public static final int maxCosts = 8;
    public static final Seq<Pathfinder.PathCost> costTypes;
    int[] tiles = new int[0];
    Flowfield[][][] cache;
    Seq<Flowfield> threadList = new Seq();
    Seq<Flowfield> mainList = new Seq();
    TaskQueue queue = new TaskQueue();
    @Nullable
    Thread thread;
    IntSeq tmpArray = new IntSeq();
    private long lastTargetRefreshMs = 0L;
    private final long[] lastThreatDirtyByTeam = new long[256];

    public PathfinderCustom() {
        this.clearCache();
        Events.on(EventType.WorldLoadEvent.class, event -> {
            this.stop();
            PathfinderExtended.refreshWorldTiles();
            this.lastTargetRefreshMs = 0L;
            Arrays.fill(this.lastThreatDirtyByTeam, 0L);
            this.tiles = new int[Vars.world.width() * Vars.world.height()];
            wwidth = Vars.world.width();
            wheight = Vars.world.height();
            this.threadList = new Seq();
            this.mainList = new Seq();
            this.clearCache();
            for (int i = 0; i < this.tiles.length; ++i) {
                Tile tile = Vars.world.tiles.geti(i);
                this.tiles[i] = this.packTile(tile);
            }
            if (Vars.state.rules.waveTeam.needsFlowField() && !Vars.net.client()) {
                this.preloadPath(this.getField(Vars.state.rules.waveTeam, 0, 0));
                Log.debug((Object)"Preloading ground enemy flowfield.");
                if (Vars.spawner.getSpawns().contains(t -> t.floor().isLiquid)) {
                    this.preloadPath(this.getField(Vars.state.rules.waveTeam, 2, 0));
                    Log.debug((Object)"Preloading naval enemy flowfield.");
                }
            }
            this.start();
        });
        Events.on(EventType.ResetEvent.class, event -> this.stop());
        Events.on(EventType.TileChangeEvent.class, event -> this.updateTile(event.tile));
        Events.on(EventType.TilePreChangeEvent.class, event -> {
            Tile tile = event.tile;
            if (tile.solid()) {
                for (int i = 0; i < 4; ++i) {
                    int arr;
                    Tile other = tile.nearby(i);
                    if (other == null || other.solid()) continue;
                    boolean otherNearSolid = false;
                    for (arr = 0; arr < 4; ++arr) {
                        Tile othernear = other.nearby(arr);
                        if (othernear == null || !othernear.solid()) continue;
                        otherNearSolid = true;
                        break;
                    }
                    arr = other.array();
                    if (otherNearSolid || this.tiles.length <= arr) continue;
                    int[] var10000 = this.tiles;
                    int n = arr;
                    var10000[n] = var10000[n] & 0xFFDFFFFF;
                }
            }
        });
    }

    private void clearCache() {
        this.cache = new Flowfield[256][8][5];
    }

    public int packTile(Tile tile) {
        Tile other;
        int i;
        boolean allDeep;
        boolean nearLiquid = false;
        boolean nearSolid = false;
        boolean nearLegSolid = false;
        boolean nearGround = false;
        boolean solid = tile.solid();
        boolean nearDeep = allDeep = tile.floor().isDeep();
        for (i = 0; i < 4; ++i) {
            other = tile.nearby(i);
            if (other == null) continue;
            Floor floor = other.floor();
            boolean osolid = other.solid();
            if (floor.isLiquid && floor.isDeep()) {
                nearLiquid = true;
            }
            if (osolid && !other.block().teamPassable) {
                nearSolid = true;
            }
            if (!floor.isLiquid) {
                nearGround = true;
            }
            if (!floor.isDeep()) {
                allDeep = false;
            } else {
                nearDeep = true;
            }
            if (other.legSolid()) {
                nearLegSolid = true;
            }
            if (!solid || tile.block().teamPassable || other.array() >= this.tiles.length) continue;
            int n = other.array();
            this.tiles[n] = this.tiles[n] | 0x200000;
        }
        if (allDeep) {
            for (i = 0; i < 4; ++i) {
                other = tile.nearby(Geometry.d8edge[i]);
                if (other == null || other.floor().isDeep()) continue;
                allDeep = false;
                break;
            }
        }
        int tid = tile.getTeamID();
        return PathTile.get((int)(tile.build == null || !solid || tile.block() instanceof CoreBlock ? 0 : Math.min((int)(tile.build.health / 40.0f), 80)), (int)(tid == 0 && tile.build != null && Vars.state.rules.coreCapture ? 255 : tid), (boolean)solid, (boolean)tile.floor().isLiquid, (boolean)tile.legSolid(), (boolean)nearLiquid, (boolean)nearGround, (boolean)nearSolid, (boolean)nearLegSolid, (boolean)tile.floor().isDeep(), (boolean)tile.floor().damages(), (boolean)allDeep, (boolean)nearDeep, (boolean)tile.block().teamPassable);
    }

    public int get(int x, int y) {
        return this.tiles[x + y * wwidth];
    }

    private void start() {
        this.stop();
        if (!Vars.net.client()) {
            this.thread = new Thread((Runnable)this, "CustomRPathfinder");
            this.thread.setPriority(1);
            this.thread.setDaemon(true);
            this.thread.start();
        }
    }

    private void stop() {
        if (this.thread != null) {
            this.thread.interrupt();
            this.thread = null;
        }
        this.queue.clear();
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public void updateTile(Tile tile) {
        if (!Vars.net.client()) {
            tile.getLinkedTiles(t -> {
                int pos = t.array();
                if (pos < this.tiles.length) {
                    this.tiles[pos] = this.packTile((Tile)t);
                }
            });
            if (tile.block() instanceof CausticCord) {
                return;
            }
            long now = Time.millis();
            if (now - this.lastTargetRefreshMs >= 400L) {
                this.lastTargetRefreshMs = now;
                for (int i = 0; i < this.mainList.size; ++i) {
                    Flowfield path = (Flowfield)this.mainList.get(i);
                    if (path == null) continue;
                    IntSeq intSeq = path.targets;
                    synchronized (intSeq) {
                        path.updateTargetPositions();
                        continue;
                    }
                }
                this.queue.post(() -> {
                    for (int i = 0; i < this.threadList.size; ++i) {
                        ((Flowfield)this.threadList.get((int)i)).dirty = true;
                    }
                });
            }
        }
    }

    private void postThreatDirty(Team team, long minCooldownMs) {
        if (Vars.net.client() || team == null) {
            return;
        }
        int tid = team.id & 0xFF;
        long now = Time.millis();
        if (now - this.lastThreatDirtyByTeam[tid] < minCooldownMs) {
            return;
        }
        this.lastThreatDirtyByTeam[tid] = now;
        this.queue.post(() -> {
            for (int i = 0; i < this.threadList.size; ++i) {
                Flowfield data = (Flowfield)this.threadList.get(i);
                if (data == null || data.team != team) continue;
                data.dirty = true;
            }
        });
    }

    public void markThreatDirty(Team team) {
        this.postThreatDirty(team, 1200L);
    }

    public void markThreatDirtyNow(Team team) {
        this.postThreatDirty(team, 350L);
    }

    @Override
    public void run() {
        while (!Vars.net.client()) {
            try {
                if (Vars.state.isPlaying()) {
                    this.queue.run();
                    for (Flowfield data : this.threadList) {
                        if (data.dirty && data.frontier.size == 0) {
                            this.updateTargets(data);
                            data.dirty = false;
                        }
                        this.updateFrontier(data, maxUpdate);
                    }
                }
                try {
                    Thread.sleep(16L);
                }
                catch (InterruptedException var3) {
                    return;
                }
            }
            catch (Throwable var4) {
                var4.printStackTrace();
            }
        }
    }

    public Flowfield getField(Team team, int costType, int fieldType) {
        if (costType < 0 || costType >= PathfinderCustom.costTypes.size || costType >= 8) {
            costType = 0;
        }
        if (this.cache[team.id][costType][fieldType] == null) {
            Flowfield field = (Flowfield)((Prov)fieldTypes.get(fieldType)).get();
            field.team = team;
            field.cost = (Pathfinder.PathCost)costTypes.get(costType);
            field.targets.clear();
            field.getPositions(field.targets);
            this.cache[team.id][costType][fieldType] = field;
            this.queue.post(() -> this.registerPath(field));
        }
        return this.cache[team.id][costType][fieldType];
    }

    @Nullable
    public Tile getTargetTileD4(Tile tile, Flowfield path) {
        return this.getTargetTile(tile, path, false);
    }

    @Nullable
    public Tile getTargetTile(Tile tile, Flowfield path) {
        return this.getTargetTile(tile, path, true);
    }

    @Nullable
    public Tile getTargetTile(Tile tile, Flowfield path, boolean diagonals) {
        return this.getTargetTile(tile, path, diagonals, 0);
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    @Nullable
    public Tile getTargetTile(Tile tile, Flowfield path, boolean diagonals, int avoidanceId) {
        int[] values;
        if (tile == null) {
            return null;
        }
        if (path == null || !path.initialized || path.targets.size == 0) {
            return tile;
        }
        if (path.refreshRate > 0 && path.refreshRate != Integer.MAX_VALUE && Time.timeSinceMillis((long)path.lastUpdateTime) > (long)path.refreshRate && path.frontier.size == 0) {
            path.lastUpdateTime = Time.millis();
            this.tmpArray.clear();
            path.getPositions(this.tmpArray);
            IntSeq intSeq = path.targets;
            synchronized (intSeq) {
                path.updateTargetPositions();
                this.queue.post(() -> this.updateTargets(path));
            }
        }
        int[] nArray = values = path.hasComplete ? path.completeWeights : path.weights;
        if (values == null) {
            return tile;
        }
        int res = path.resolution;
        int ww = path.width;
        int apos = tile.x / res + tile.y / res * ww;
        if (apos < 0 || apos >= values.length) {
            return tile;
        }
        int value = values[apos];
        Point2[] points = diagonals ? Geometry.d8 : Geometry.d4;
        int[] avoid = avoidanceId <= 0 ? null : Vars.avoidance.getAvoidance();
        Tile current = null;
        int tl = 0;
        for (Point2 point : points) {
            int avoidance;
            int cost;
            int packed;
            int dx = tile.x + point.x * res;
            int dy = tile.y + point.y * res;
            Tile other = Vars.world.tile(dx, dy);
            if (other == null || (packed = dx / res + dy / res * ww) < 0 || packed >= values.length || (cost = values[packed] + (avoidance = avoid == null ? 0 : (avoid[packed] > Integer.MAX_VALUE - avoidanceId ? 1 : 0))) >= value || avoidance != 0 || current != null && cost >= tl || !path.passable(packed) || point.x != 0 && point.y != 0 && (!path.passable((tile.x + point.x) / res + tile.y / res * ww) || !path.passable(tile.x / res + (tile.y + point.y) / res * ww))) continue;
            current = other;
            tl = cost;
        }
        if (current == null || tl == -1 || path.cost == ((Pathfinder.PathCost[])PathfinderCustom.costTypes.items)[0] && current.dangerous() && !tile.dangerous()) {
            return tile;
        }
        return current;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    @Nullable
    public Tile getTargetTileDodge(Tile tile, Flowfield path, Seq<Tile> dangerTile) {
        int[] values;
        if (tile == null) {
            return null;
        }
        if (path == null || !path.initialized) {
            return tile;
        }
        if (path.refreshRate > 0 && Time.timeSinceMillis((long)path.lastUpdateTime) > (long)path.refreshRate) {
            path.lastUpdateTime = Time.millis();
            this.tmpArray.clear();
            path.getPositions(this.tmpArray);
            IntSeq intSeq = path.targets;
            synchronized (intSeq) {
                if (path.targets.size != 1 || this.tmpArray.size != 1 || path.targets.first() != this.tmpArray.first()) {
                    path.updateTargetPositions();
                    this.queue.post(() -> this.updateTargets(path));
                }
            }
        }
        int[] nArray = values = path.hasComplete ? path.completeWeights : path.weights;
        if (values == null) {
            return tile;
        }
        int apos = tile.array();
        if (apos < 0 || apos >= values.length) {
            return tile;
        }
        int value = values[apos];
        Tile current = null;
        Tile danger = null;
        int tl = 0;
        Point2[] var8 = DirectionalGenerator.generateDirections(6, false);
        int var9 = var8.length;
        if (dangerTile != null && !dangerTile.isEmpty()) {
            float nearestDst2 = Float.MAX_VALUE;
            for (Tile candidate : dangerTile) {
                float dst2;
                if (candidate == null || !((dst2 = candidate.dst2((Position)tile)) < nearestDst2)) continue;
                nearestDst2 = dst2;
                danger = candidate;
            }
        }
        for (int var10 = 0; var10 < var9; ++var10) {
            int packed;
            Point2 point = var8[var10];
            int dx = tile.x + point.x;
            int dy = tile.y + point.y;
            Tile other = Vars.world.tile(dx, dy);
            if (other == null) continue;
            if (danger == null) {
                packed = Vars.world.packArray(dx, dy);
                if (values[packed] >= value || current != null && values[packed] >= tl || !path.passable(packed) || point.x != 0 && point.y != 0 && (!path.passable(Vars.world.packArray(tile.x + point.x, (int)tile.y)) || !path.passable(Vars.world.packArray((int)tile.x, tile.y + point.y)))) continue;
                current = other;
                tl = values[packed];
                continue;
            }
            if (!(danger.dst((Position)other) > 40.0f) || values[packed = Vars.world.packArray(dx, dy)] >= value || current != null && values[packed] >= tl || !path.passable(packed) || point.x != 0 && point.y != 0 && (!path.passable(Vars.world.packArray(tile.x + point.x, (int)tile.y)) || !path.passable(Vars.world.packArray((int)tile.x, tile.y + point.y)))) continue;
            current = other;
            tl = values[packed];
        }
        if (current != null && tl != -1 && (path.cost != ((Pathfinder.PathCost[])PathfinderCustom.costTypes.items)[0] || !current.dangerous() || tile.dangerous())) {
            return current;
        }
        return tile;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private void updateTargets(Flowfield path) {
        ++path.search;
        if (path.search >= Short.MAX_VALUE) {
            Arrays.fill(path.searches, (short)0);
            path.search = 1;
        }
        if (path.inQueue != null) {
            Arrays.fill(path.inQueue, false);
        }
        IntSeq intSeq = path.targets;
        synchronized (intSeq) {
            if (path.targets.size == 0) {
                path.hasComplete = false;
            }
            for (int i = 0; i < path.targets.size; ++i) {
                int pos = path.targets.get(i);
                if (pos < 0 || pos >= path.weights.length) continue;
                path.weights[pos] = 0;
                path.searches[pos] = (short)path.search;
                if (path.inQueue != null && path.inQueue[pos]) continue;
                path.frontier.addFirst(pos);
                if (path.inQueue == null) continue;
                path.inQueue[pos] = true;
            }
        }
    }

    private void preloadPath(Flowfield path) {
        path.updateTargetPositions();
        this.registerPath(path);
        this.updateFrontier(path, -1L);
    }

    private void registerPath(Flowfield path) {
        path.lastUpdateTime = Time.millis();
        path.setup();
        this.threadList.add((Object)path);
        Core.app.post(() -> this.mainList.add((Object)path));
        Arrays.fill(path.weights, -1);
        if (path.inQueue != null) {
            Arrays.fill(path.inQueue, false);
        }
        for (int i = 0; i < path.targets.size; ++i) {
            int pos = path.targets.get(i);
            if (pos < 0 || pos >= path.weights.length) continue;
            path.weights[pos] = 0;
            if (path.inQueue != null && path.inQueue[pos]) continue;
            path.frontier.addFirst(pos);
            if (path.inQueue == null) continue;
            path.inQueue[pos] = true;
        }
    }

    private void updateFrontier(Flowfield path, long nsToRun) {
        boolean hadAny = path.frontier.size > 0;
        long start = Time.nanos();
        int counter = 0;
        boolean[] queued = path.inQueue;
        while (path.frontier.size > 0) {
            int tile = path.frontier.removeLast();
            if (queued != null && tile >= 0 && tile < queued.length) {
                queued[tile] = false;
            }
            if (path.weights == null) {
                return;
            }
            int cost = path.weights[tile];
            if (path.frontier.size >= Vars.world.width() * Vars.world.height()) {
                path.frontier.clear();
                if (queued != null) {
                    Arrays.fill(queued, false);
                }
                return;
            }
            if (cost != -1) {
                for (Point2 point : Geometry.d4) {
                    boolean isCordField;
                    int newPos;
                    int otherCost;
                    int dx = tile % wwidth + point.x;
                    int dy = tile / wwidth + point.y;
                    if (dx < 0 || dy < 0 || dx >= wwidth || dy >= wheight || (otherCost = path.cost.getCost(path.team.id, this.tiles[newPos = tile + point.x + point.y * wwidth])) == -1) continue;
                    boolean bl = isCordField = path.cost == ((Pathfinder.PathCost[])PathfinderCustom.costTypes.items)[3];
                    if (path.weights[newPos] <= cost + (otherCost += NeoplasmColonyManager.getGlobalFlowPenalty(path.team.id, dx, dy, isCordField)) && path.searches[newPos] >= path.search) continue;
                    path.weights[newPos] = cost + otherCost;
                    path.searches[newPos] = (short)path.search;
                    if (queued != null && queued[newPos]) continue;
                    path.frontier.addFirst(newPos);
                    if (queued == null) continue;
                    queued[newPos] = true;
                }
            }
            if (nsToRun < 0L || counter++ < 200) continue;
            counter = 0;
            if (Time.timeSinceNanos((long)start) < nsToRun) continue;
            return;
        }
        if (hadAny && path.frontier.size == 0) {
            System.arraycopy(path.weights, 0, path.completeWeights, 0, path.weights.length);
            path.hasComplete = true;
        }
    }

    static {
        fieldTypes = Seq.with((Object[])new Prov[]{EnemyCoreField::new, SteamVentField::new, OresField::new});
        costTypes = Seq.with((Object[])new Pathfinder.PathCost[]{(team, tile) -> PathTile.allDeep((int)tile) || (PathTile.team((int)tile) == team && !PathTile.teamPassable((int)tile) || PathTile.team((int)tile) == 0) && PathTile.solid((int)tile) ? -1 : 1 + PathTile.health((int)tile) * 5 + (PathTile.nearSolid((int)tile) ? 2 : 0) + (PathTile.nearLiquid((int)tile) ? 6 : 0) + (PathTile.deep((int)tile) ? 6000 : 0) + (PathTile.damages((int)tile) ? 30 : 0), (team, tile) -> PathTile.legSolid((int)tile) ? -1 : 1 + (PathTile.deep((int)tile) ? 6000 : 0) + (PathTile.solid((int)tile) ? 5 : 0), (team, tile) -> (!PathTile.liquid((int)tile) || PathTile.solid((int)tile) ? 6000 : 1) + PathTile.health((int)tile) * 5 + (PathTile.nearGround((int)tile) || PathTile.nearSolid((int)tile) ? 14 : 0) + (PathTile.deep((int)tile) ? 0 : 1) + (PathTile.damages((int)tile) ? 35 : 0), (team, tile) -> PathTile.deep((int)tile) || PathTile.liquid((int)tile) || PathTile.team((int)tile) == 0 && PathTile.solid((int)tile) ? -1 : 1 + PathTile.health((int)tile) * 3 + (PathTile.nearSolid((int)tile) ? 2 : 0) + (PathTile.nearLiquid((int)tile) ? 2 : 0), (team, tile) -> 1, (team, tile) -> (PathTile.team((int)tile) == team && !PathTile.teamPassable((int)tile) || PathTile.team((int)tile) == 0) && PathTile.solid((int)tile) ? -1 : 1 + PathTile.health((int)tile) * 5 + (PathTile.nearSolid((int)tile) ? 2 : 0)});
    }

    public static abstract class Flowfield {
        protected int refreshRate;
        protected Team team = Team.derelict;
        protected Pathfinder.PathCost cost = (Pathfinder.PathCost)costTypes.get(0);
        protected volatile boolean hasComplete;
        protected boolean dirty = false;
        public int[] weights;
        public short[] searches;
        public int[] completeWeights;
        protected boolean[] inQueue;
        public final int resolution;
        public final int width;
        public final int height;
        final IntQueue frontier = new IntQueue();
        final IntSeq targets = new IntSeq();
        int search = 1;
        long lastUpdateTime;
        boolean initialized;

        public Flowfield() {
            this(1);
        }

        public Flowfield(int resolution) {
            this.resolution = resolution;
            this.width = Mathf.ceil((float)((float)wwidth / (float)resolution));
            this.height = Mathf.ceil((float)((float)wheight / (float)resolution));
        }

        void setup() {
            int length = this.width * this.height;
            this.weights = new int[length];
            this.searches = new short[length];
            this.completeWeights = new int[length];
            this.inQueue = new boolean[length];
            this.frontier.ensureCapacity(length / 4);
            this.initialized = true;
        }

        public int getCost(int[] tiles, int pos) {
            return this.cost.getCost(this.team.id, tiles[pos]);
        }

        public boolean hasTargets() {
            return this.targets.size > 0;
        }

        @Nullable
        public Tile getNextTile(Tile from, boolean diagonals) {
            return RVars.pathfinderCustom.getTargetTile(from, this, diagonals);
        }

        @Nullable
        public Tile getNextTile(Tile from) {
            return RVars.pathfinderCustom.getTargetTile(from, this);
        }

        @Nullable
        public Tile getNextTile(Tile from, int unitAvoidanceId) {
            return RVars.pathfinderCustom.getTargetTile(from, this, true, unitAvoidanceId);
        }

        public boolean hasCompleteWeights() {
            return this.hasComplete && this.completeWeights != null;
        }

        public int weightAt(Tile tile) {
            int[] values;
            if (tile == null) {
                return -1;
            }
            int[] nArray = values = this.hasComplete && this.completeWeights != null ? this.completeWeights : this.weights;
            if (values == null) {
                return -1;
            }
            int idx = tile.x / this.resolution + tile.y / this.resolution * this.width;
            if (idx < 0 || idx >= values.length) {
                return -1;
            }
            return values[idx];
        }

        public void updateTargetPositions() {
            this.targets.clear();
            this.getPositions(this.targets);
        }

        public boolean needsRefresh() {
            return this.refreshRate == 0;
        }

        protected boolean passable(int pos) {
            int amount = this.cost.getCost(this.team.id, RVars.pathfinderCustom.tiles[pos]);
            return amount != -1 && (this.cost != costTypes.get(2) || amount < 6000);
        }

        protected abstract void getPositions(IntSeq var1);
    }

    public static class EnemyCoreField
    extends Flowfield {
        @Override
        protected void getPositions(IntSeq out) {
            for (Building other : Vars.indexer.getEnemy(this.team, BlockFlag.core)) {
                out.add(other.tile.array());
            }
            if (Vars.state.rules.waves && this.team == Vars.state.rules.defaultTeam) {
                for (Building other : Vars.spawner.getSpawns()) {
                    out.add(other.array());
                }
            }
        }
    }

    public static class OresField
    extends Flowfield {
        public OresField() {
            this.refreshRate = 900;
        }

        @Override
        protected void getPositions(IntSeq out) {
            if (PathfinderExtended.Ores.isEmpty() && Vars.world != null && Vars.world.tiles != null) {
                PathfinderExtended.refreshWorldTiles();
            }
            HashSet<Integer> added = new HashSet<Integer>();
            for (Tile tile : PathfinderExtended.Ores) {
                if (tile == null || tile.floor() == null) continue;
                if (tile.build == null && !tile.solid() && tile.drop() != null && RVars.canDrill(tile.drop()) && !tile.floor().isDeep() && !tile.floor().isLiquid && tile.floor().liquidDrop == null && added.add(tile.array())) {
                    out.add(tile.array());
                }
                if (tile.build != null || tile.wallDrop() == null || !RVars.canDrill(tile.wallDrop())) continue;
                for (Point2 dir : Geometry.d4) {
                    Tile approach = Vars.world.tile(tile.x + dir.x, tile.y + dir.y);
                    if (approach == null || approach.build != null || approach.solid() || approach.floor() == null || approach.floor().isDeep() || approach.floor().isLiquid || approach.floor().liquidDrop != null || !added.add(approach.array())) continue;
                    out.add(approach.array());
                }
            }
        }
    }

    public static class SteamVentField
    extends Flowfield {
        public SteamVentField() {
            this.refreshRate = 900;
        }

        @Override
        protected void getPositions(IntSeq out) {
            if (PathfinderExtended.SteamVents.isEmpty() && PathfinderExtended.Ores.isEmpty() && Vars.world != null && Vars.world.tiles != null) {
                PathfinderExtended.refreshWorldTiles();
            }
            for (Tile tile : PathfinderExtended.SteamVents) {
                if (tile == null || tile.floor() == null || tile.floor().attributes.get(Attribute.steam) <= 0.0f || tile.build != null && tile.build.team == this.team) continue;
                float steam = 0.0f;
                for (int dy = -1; dy < 2; ++dy) {
                    for (int dx = -1; dx < 2; ++dx) {
                        Tile vents = Vars.world.tile(tile.x + dx, tile.y + dy);
                        if (vents == null || vents.floor() == null || vents.build != null && vents.build.team == this.team || vents.floor().attributes.get(Attribute.steam) <= 0.0f) continue;
                        steam += vents.floor().attributes.get(Attribute.steam);
                    }
                }
                if (!(steam >= 9.0f)) continue;
                out.add(tile.array());
            }
        }
    }

    public static class PositionTarget
    extends Flowfield {
        public final Position position;

        public PositionTarget(Position position) {
            this.position = position;
            this.refreshRate = 900;
        }

        @Override
        public void getPositions(IntSeq out) {
            out.add(Vars.world.packArray(World.toTile((float)this.position.getX()), World.toTile((float)this.position.getY())));
        }
    }
}

