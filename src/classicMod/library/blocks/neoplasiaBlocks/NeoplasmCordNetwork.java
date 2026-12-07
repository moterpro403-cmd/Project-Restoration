package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.struct.Seq;
import arc.util.Time;
import classicMod.content.RBlocks;
import classicMod.library.ai.NeoplasmPerfMonitor;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.game.EventType;
import mindustry.game.EventType.Trigger;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Groups;
import mindustry.world.Block;
import mindustry.world.Tile;
import mindustry.world.blocks.environment.Prop;
import mindustry.world.blocks.environment.SteamVent;

import java.util.ArrayDeque;
import java.util.HashSet;

/**
 * Tracks which Neoplasm buildings are physically connected to a Heart,
 * propagates vascular pressure across living tissue, and lets disconnected
 * cord segments lay a short, safe bridge back to the network.
 */
public final class NeoplasmCordNetwork {
    private static final float scanInterval = 120f;
    private static final float pressureAttenuation = 0.985f;
    public static final int maxVascularHops = 180;
    public static final float minGrowthPressure = 0.12f;
    private static final int teamSlots = 256;

    private static boolean[][] connectedTiles = new boolean[teamSlots][];
    private static Object worldRef;
    private static int worldWidth = -1;
    private static int worldHeight = -1;
    private static float nextScan = -1f;
    private static float nextRepair = -1f;
    private static float lastManagerTick = Float.NEGATIVE_INFINITY;
    private static final float repairInterval = 12f;
    private static final int maxPendingRepairs = 512;
    private static final ArrayDeque<RepairRequest> pendingRepairs = new ArrayDeque<>();
    private static final HashSet<Long> repairKeys = new HashSet<>();
    private static final Seq<Building> scanQueue = new Seq<>();
    private static final Seq<NeoplasmBlock.NeoplasmBuilding> pressureQueue = new Seq<>();
    private static final Seq<CausticHeart.HeartBuilding> heartsScratch = new Seq<>();
    private static final Seq<CausticCord.CordBuild> cordsScratch = new Seq<>();
    private static final int maxRepairDiameter = 65;
    private static final int maxRepairCells = maxRepairDiameter * maxRepairDiameter;
    private static final int[] repairParent = new int[maxRepairCells];
    private static final int[] repairQueue = new int[maxRepairCells];
    private static final int[] repairPath = new int[maxRepairCells];

    private NeoplasmCordNetwork() {
    }

    private static boolean initialized;

    /** Register global maintenance once; clear cached state on world transitions. */
    public static void init() {
        if (initialized) return;
        initialized = true;
        Events.run(Trigger.update, NeoplasmCordNetwork::update);
        Events.on(EventType.WorldLoadEvent.class, e -> clear());
        Events.on(EventType.ResetEvent.class, e -> clear());
    }

    /** Refresh the Heart-connected components at most once every two seconds. */
    public static void update() {
        long perfStart = NeoplasmPerfMonitor.startTimer();
        try {
            updateInternal();
        } finally {
            NeoplasmPerfMonitor.endTimer(NeoplasmPerfMonitor.TIMER_CORD, perfStart);
        }
    }

    private static void updateInternal() {
        if (Vars.world == null || (Vars.net != null && Vars.net.client())) return;

        int width = Vars.world.width();
        int height = Vars.world.height();
        if (width <= 0 || height <= 0) return;

        if (worldRef != Vars.world || width != worldWidth || height != worldHeight) {
            clear();
            worldRef = Vars.world;
            worldWidth = width;
            worldHeight = height;
        }

        if (lastManagerTick == Time.time) return;
        lastManagerTick = Time.time;

        processRepairs();

        if (nextScan >= 0f && Time.time < nextScan) return;
        nextScan = Time.time + scanInterval;
        long scanStart = NeoplasmPerfMonitor.startTimer();
        NeoplasmPerfMonitor.cordScan();

        for (boolean[] teamTiles : connectedTiles) {
            if (teamTiles != null) java.util.Arrays.fill(teamTiles, false);
        }

        heartsScratch.clear();
        cordsScratch.clear();
        if (Groups.build != null) {
            Groups.build.each(build -> {
                if (build == null || !build.isValid() || build.tile == null) return;
                if (build instanceof CausticHeart.HeartBuilding heart) {
                    heartsScratch.add(heart);
                } else if (build instanceof CausticCord.CordBuild cord) {
                    cordsScratch.add(cord);
                }
            });
        }

        Seq<Building> queue = scanQueue;
        for (int h = 0; h < heartsScratch.size; h++) {
            CausticHeart.HeartBuilding heart = heartsScratch.get(h);
            if (!heart.isValid() || heart.team == null || heart.team.id < 0 || heart.team.id >= teamSlots) continue;

            int teamId = heart.team.id;
            if (connectedTiles[teamId] == null || connectedTiles[teamId].length != width * height) {
                connectedTiles[teamId] = new boolean[width * height];
            }

            queue.clear();
            int rootIndex = heart.tile == null ? -1 : heart.tile.array();
            if (rootIndex < 0 || rootIndex >= connectedTiles[teamId].length || connectedTiles[teamId][rootIndex]) continue;
            connectedTiles[teamId][rootIndex] = true;
            queue.add(heart);
            int cursor = 0;

            while (cursor < queue.size) {
                Building current = queue.get(cursor++);
                if (!(current instanceof NeoplasmBlock.NeoplasmBuilding)
                        || !current.isValid() || current.team != heart.team || current.tile == null) continue;

                for (Building neighbor : current.proximity) {
                    if (neighbor instanceof NeoplasmBlock.NeoplasmBuilding
                            && neighbor.team == heart.team && neighbor.isValid() && neighbor.tile != null) {
                        int neighborIndex = neighbor.tile.array();
                        if (neighborIndex >= 0 && neighborIndex < connectedTiles[teamId].length
                                && !connectedTiles[teamId][neighborIndex]) {
                            connectedTiles[teamId][neighborIndex] = true;
                            queue.add(neighbor);
                        }
                    }
                }
            }
        }

        updateVascularPressure();
        NeoplasmPerfMonitor.endTimer(NeoplasmPerfMonitor.TIMER_CORD_SCAN, scanStart);
    }

    /**
     * Propagate Heart output through connected cords and intermediate living
     * Neoplasm structures (spawners, crafters, turrets, drills) so arteries
     * continuing beyond a pod or turret retain vascular pressure.
     */
    private static void updateVascularPressure() {
        if (Vars.world == null) return;
        Seq<NeoplasmBlock.NeoplasmBuilding> queue = pressureQueue;
        queue.clear();

        // Reset derived vascular state on all live cords.
        for (int i = 0; i < cordsScratch.size; i++) {
            CausticCord.CordBuild cord = cordsScratch.get(i);
            cord.connected = false;
            cord.hopDistance = Integer.MAX_VALUE;
            cord.vascularPressure = 0f;
        }

        // Track pressure/hops for non-cord Neoplasm bridges using tile-indexed scratch arrays
        // avoided via a tiny identity map so pressure flows smoothly across spawners/turrets.
        java.util.IdentityHashMap<NeoplasmBlock.NeoplasmBuilding, Float> bridgePressure = new java.util.IdentityHashMap<>();
        java.util.IdentityHashMap<NeoplasmBlock.NeoplasmBuilding, Integer> bridgeHops = new java.util.IdentityHashMap<>();

        // Multi-source seed from every live Heart.
        for (int h = 0; h < heartsScratch.size; h++) {
            CausticHeart.HeartBuilding heart = heartsScratch.get(h);
            if (!heart.isValid() || heart.team == null) continue;
            float sourcePressure = heart.outputPressure();
            if (sourcePressure <= 0.01f) continue;

            for (Building neighbor : heart.proximity) {
                if (!(neighbor instanceof NeoplasmBlock.NeoplasmBuilding neo)
                        || !neo.isValid() || neo.team != heart.team || neo instanceof CausticHeart.HeartBuilding) continue;
                float pressure = sourcePressure * pressureAttenuation;
                if (neo instanceof CausticCord.CordBuild cord) {
                    if (pressure > cord.vascularPressure + 0.001f) {
                        cord.connected = pressure >= minGrowthPressure;
                        cord.hopDistance = 1;
                        cord.vascularPressure = pressure;
                        if (cord.connected) queue.add(cord);
                    }
                } else {
                    Float prev = bridgePressure.get(neo);
                    if (prev == null || pressure > prev + 0.001f) {
                        bridgePressure.put(neo, pressure);
                        bridgeHops.put(neo, 1);
                        if (pressure >= minGrowthPressure) queue.add(neo);
                    }
                }
            }
        }

        int cursor = 0;
        while (cursor < queue.size) {
            NeoplasmBlock.NeoplasmBuilding current = queue.get(cursor++);
            if (current == null || !current.isValid() || current.tile == null) continue;

            float curPressure;
            int curHop;
            if (current instanceof CausticCord.CordBuild cord) {
                if (!cord.connected) continue;
                curPressure = cord.vascularPressure;
                curHop = cord.hopDistance;
            } else {
                Float p = bridgePressure.get(current);
                Integer hp = bridgeHops.get(current);
                if (p == null || hp == null) continue;
                curPressure = p;
                curHop = hp;
            }

            if (curHop >= maxVascularHops) continue;
            float nextPressure = curPressure * pressureAttenuation;
            if (nextPressure < minGrowthPressure) continue;
            int nextHop = curHop + 1;

            for (Building neighbor : current.proximity) {
                if (!(neighbor instanceof NeoplasmBlock.NeoplasmBuilding next)
                        || !next.isValid() || next.team != current.team
                        || next instanceof CausticHeart.HeartBuilding) continue;

                if (next instanceof CausticCord.CordBuild cord) {
                    if (nextPressure > cord.vascularPressure + 0.001f) {
                        cord.connected = true;
                        cord.hopDistance = Math.min(cord.hopDistance, nextHop);
                        cord.vascularPressure = nextPressure;
                        queue.add(cord);
                    }
                } else {
                    Float prev = bridgePressure.get(next);
                    if (prev == null || nextPressure > prev + 0.001f) {
                        bridgePressure.put(next, nextPressure);
                        bridgeHops.put(next, nextHop);
                        queue.add(next);
                    }
                }
            }
        }

        for (int i = 0; i < cordsScratch.size; i++) {
            cordsScratch.get(i).refreshConnections();
        }
    }

    /** Queue a repair request; actual path searches are globally throttled. */
    public static void requestReconnect(Tile start, Team team, int maxRadius) {
        if (Vars.world == null || (Vars.net != null && Vars.net.client()) || start == null || team == null) return;
        if (isConnected(team, start) || pendingRepairs.size() >= maxPendingRepairs) return;
        long key = ((long) team.id << 32) ^ (start.array() & 0xffffffffL);
        if (repairKeys.add(key)) {
            pendingRepairs.addLast(new RepairRequest(start, team, maxRadius, key));
        }
    }

    private static void processRepairs() {
        if (pendingRepairs.isEmpty() || (nextRepair >= 0f && Time.time < nextRepair)) return;
        nextRepair = Time.time + repairInterval;

        RepairRequest request = pendingRepairs.pollFirst();
        if (request == null) return;
        repairKeys.remove(request.key);

        if (request.start == null || request.team == null || isConnected(request.team, request.start)) return;
        NeoplasmPerfMonitor.cordRepair();
        long repairStart = NeoplasmPerfMonitor.startTimer();
        try {
            tryReconnect(request.start, request.team, request.maxRadius);
        } finally {
            NeoplasmPerfMonitor.endTimer(NeoplasmPerfMonitor.TIMER_REPAIR, repairStart);
        }
    }

    private static final class RepairRequest {
        final Tile start;
        final Team team;
        final int maxRadius;
        final long key;

        RepairRequest(Tile start, Team team, int maxRadius, long key) {
            this.start = start;
            this.team = team;
            this.maxRadius = maxRadius;
            this.key = key;
        }
    }

    /** Whether a tile belongs to a component physically connected to a Heart. */
    public static boolean isConnected(Team team, Tile tile) {
        if (team == null || tile == null || team.id < 0 || team.id >= teamSlots) return false;
        boolean[] teamTiles = connectedTiles[team.id];
        if (teamTiles == null) return false;
        int index = tile.array();
        return index >= 0 && index < teamTiles.length && teamTiles[index];
    }

    /** True for living Neoplasm structures that can form part of a vascular chain. */
    public static boolean isVascularBlock(Building building) {
        return building != null && building.isValid()
                && building instanceof NeoplasmBlock.NeoplasmBuilding;
    }

    /** Building overload used by support organisms when checking a nearby artery. */
    public static boolean isConnected(Building building) {
        return building != null && building.isValid() && building.tile != null
                && isConnected(building.team, building.tile);
    }

    /**
     * Finds a short four-direction route from a disconnected cord to any
     * Heart-connected tile. Only empty terrain, props, vents and friendly
     * Neoplasm buildings may be crossed. The first missing cord tile is built.
     */
    public static boolean tryReconnect(Tile start, Team team, int maxRadius) {
        if (Vars.world == null || (Vars.net != null && Vars.net.client()) || start == null || team == null) return false;
        if (isConnected(team, start)) return false;

        int radius = Math.max(4, Math.min(maxRadius, 32));
        int diameter = radius * 2 + 1;
        int cellCount = diameter * diameter;
        int[] parent = repairParent;
        int[] queue = repairQueue;
        int[] reversePath = repairPath;
        java.util.Arrays.fill(parent, 0, cellCount, -1);

        int origin = radius * diameter + radius;
        parent[origin] = origin;
        int head = 0, tail = 0;
        queue[tail++] = origin;
        int goal = -1;

        while (head < tail) {
            int currentIndex = queue[head++];
            int localX = currentIndex % diameter;
            int localY = currentIndex / diameter;
            int worldX = start.x + localX - radius;
            int worldY = start.y + localY - radius;
            Tile current = Vars.world.tile(worldX, worldY);
            if (current == null) continue;

            if (currentIndex != origin && isConnected(team, current)) {
                goal = currentIndex;
                break;
            }

            for (int direction = 0; direction < 4; direction++) {
                int nextX = localX + (direction == 0 ? 1 : direction == 2 ? -1 : 0);
                int nextY = localY + (direction == 1 ? 1 : direction == 3 ? -1 : 0);
                if (nextX < 0 || nextY < 0 || nextX >= diameter || nextY >= diameter) continue;

                int nextIndex = nextX + nextY * diameter;
                if (parent[nextIndex] != -1) continue;

                Tile next = Vars.world.tile(start.x + nextX - radius, start.y + nextY - radius);
                if (next == null || !canTraverse(next, team)) continue;

                parent[nextIndex] = currentIndex;
                queue[tail++] = nextIndex;
            }
        }

        if (goal < 0) return false;

        int pathSize = 0;
        int cursor = goal;
        while (cursor != origin && cursor >= 0 && pathSize < reversePath.length) {
            reversePath[pathSize++] = cursor;
            cursor = parent[cursor];
        }
        if (cursor != origin || pathSize == 0) return false;

        for (int i = pathSize - 1; i >= 0; i--) {
            int pathIndex = reversePath[i];
            int localX = pathIndex % diameter;
            int localY = pathIndex / diameter;
            Tile step = Vars.world.tile(start.x + localX - radius, start.y + localY - radius);
            if (step == null || step.build != null || !isPlaceable(step)) continue;

            Tile previous;
            if (i == pathSize - 1) {
                previous = start;
            } else {
                int previousIndex = reversePath[i + 1];
                previous = Vars.world.tile(
                        start.x + previousIndex % diameter - radius,
                        start.y + previousIndex / diameter - radius
                );
            }

            NeoplasmBlock.setNeoplasmBlock(step, RBlocks.cord, team, 0);
            if (step.build instanceof CausticCord.CordBuild cord && previous != null) {
                int rel = previous.relativeTo(step);
                if (rel >= 0) cord.facingRot = rel;
            }
            return true;
        }

        return false;
    }

    private static boolean canTraverse(Tile tile, Team team) {
        if (tile == null || tile.floor() == null || tile.floor().isDeep()
                || tile.floor().isLiquid || tile.floor().liquidDrop != null) return false;
        if (isConnected(team, tile)) return true;

        Block block = tile.block();
        if (block == null || block.solid || block instanceof mindustry.world.blocks.environment.StaticWall) return false;
        if (block == Blocks.air || block instanceof Prop || block instanceof SteamVent) return tile.build == null;
        return block instanceof NeoplasmBlock && tile.build != null && tile.build.team == team;
    }

    private static boolean isPlaceable(Tile tile) {
        if (tile == null || tile.floor() == null || tile.floor().isDeep()
                || tile.floor().isLiquid || tile.floor().liquidDrop != null || !tile.floor().placeableOn) return false;
        Block block = tile.block();
        if (block == null || block.solid || block instanceof mindustry.world.blocks.environment.StaticWall) return false;
        return (block == Blocks.air || block instanceof Prop || block instanceof SteamVent) && tile.build == null;
    }

    /** Reset all cached component data after a world change. */
    public static void clear() {
        connectedTiles = new boolean[teamSlots][];
        worldRef = null;
        worldWidth = -1;
        worldHeight = -1;
        nextScan = -1f;
        nextRepair = -1f;
        lastManagerTick = Float.NEGATIVE_INFINITY;
        pendingRepairs.clear();
        repairKeys.clear();
        heartsScratch.clear();
        cordsScratch.clear();
        scanQueue.clear();
        pressureQueue.clear();
    }
}
