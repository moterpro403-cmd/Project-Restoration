package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import arc.math.geom.*;
import arc.struct.*;
import arc.util.*;
import arc.util.io.*;
import classicMod.content.*;
import classicMod.library.ai.*;
import mindustry.Vars;
import mindustry.ai.*;
import mindustry.content.*;
import mindustry.entities.*;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.graphics.*;
import mindustry.type.*;
import mindustry.world.*;
import mindustry.world.blocks.Autotiler;
import mindustry.world.blocks.defense.turrets.Turret;
import mindustry.world.meta.*;

import static classicMod.content.RVars.CordCanDrill;
import static mindustry.Vars.itemSize;

public class CausticCord extends NeoplasmBlock implements Autotiler {
    public TextureRegion[] tiles;
    public TextureRegion[][] regions;

    public boolean source = false;

    /** Chance that a growing tip also forks a second branch into open space. */
    public float tipForkChance = 0.12f;
    /** Chance per pulse that a straight interior vein segment sprouts a side branch. */
    public float sideBranchChance = 0.035f;
    /** Free tiles a new branch keeps clear from other Neoplasm structures. */
    public int branchClearance = 3;
    /** Corrosive damage dealt per heartbeat pulse to adjacent hostile blocks (e.g. vent condensers). */
    public float corrosionDamage = 8f;

    // Reused per-frame tint so cords do not allocate a Color every draw call.
    private static final Color cordTint = new Color();

    public CausticCord(String name) {
        super(name);

        group = BlockGroup.transportation;
        hasItems = true;
        targetable = true;
        solid = false;
        unloadable = false;

        rotate = false;
        isCord = true;

        itemCapacity = 1;
        liquidCapacity = 50f;
        priority = -1.0F;
        noUpdateDisabled = false;
    }

    @Override
    public void load() {
        super.load();
        tiles = new TextureRegion[47];
        for (int i = 0; i < tiles.length; i++) {
            tiles[i] = Core.atlas.find(name + "-" + i);
        }
    }

    public boolean blendsArmored(Tile tile, int rotation, int otherx, int othery, int otherrot, Block otherblock) {
        return Point2.equals(tile.x + Geometry.d4(rotation).x, tile.y + Geometry.d4(rotation).y, otherx, othery)
                || !otherblock.rotatedOutput(otherx, othery) && Edges.getFacingEdge(otherblock, otherx, othery, tile) != null && Edges.getFacingEdge(otherblock, otherx, othery, tile).relativeTo(tile) == rotation
                || otherblock.rotatedOutput(otherx, othery) && otherblock instanceof CausticCord && Point2.equals(otherx + Geometry.d4(otherrot).x, othery + Geometry.d4(otherrot).y, tile.x, tile.y);
    }

    @Override
    public TextureRegion[] icons() {
        return new TextureRegion[]{Core.atlas.find(name + "-0")};
    }

    @Override
    public boolean blends(Tile tile, int rotation, int otherx, int othery, int otherrot, Block otherblock) {
        return otherblock.outputsItems() && this.blendsArmored(tile, rotation, otherx, othery, otherrot, otherblock)
                || this.lookingAt(tile, rotation, otherx, othery, otherblock) && otherblock.hasItems;
    }

    public class CordBuild extends NeoplasmBuilding {

        /** Derived vascular state, refreshed by NeoplasmCordNetwork. */
        public boolean connected;
        public int hopDistance = Integer.MAX_VALUE;
        public float vascularPressure;
        public int connectionMask;

        /** Refresh visual adjacency without changing the existing transport interfaces. */
        public void refreshConnections() {
            int mask = 0;
            if (Vars.world == null || tile == null) {
                connectionMask = 0;
                return;
            }
            for (int i = 0; i < 4; i++) {
                Point2 direction = Geometry.d4[i];
                Tile other = Vars.world.tile(tile.x + direction.x, tile.y + direction.y);
                if (other == null || other.build == null || other.build.team != team) continue;
                if (other.build instanceof CordBuild
                        || other.build instanceof CausticHeart.HeartBuilding
                        || other.build instanceof NeoplasmBuilding) {
                    mask |= (1 << i);
                }
            }
            connectionMask = mask;
        }

        int facingRot = 1;
        public float progress;
        // Counts unsuccessful growth attempts; a blocked route triggers a new destination.
        public int growRestart = 0;

        // Runs at a low frequency so a large cord network does not flood mobile devices with searches.
        private float networkRepairTimer = 0f;
        private static final float networkRepairInterval = 180f;

        // Each cord keeps its own expansion cooldown, independent of other cords.
        private static final float cordGrowthInterval = 60f;
        private float nextCordGrowthTime = -1f;

        public Seq<Tile> Queue = new Seq<>();

        @Nullable
        public Item current;
        /** Last building that handed cargo to this cord; avoids immediate backtracking. */
        @Nullable
        private Building lastItemSource;
        public int blendbits;
        public int xscl = 1;
        public int yscl = 1;

        public int task = 0;

        @Nullable
        public CordBuild prev;

        int[] bitmask = new int[]{
                39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24,
                38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25,
                39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24,
                38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25,
                3,  4,  3,  4, 15, 40, 15, 20,  3,  4,  3,  4, 15, 40, 15, 20,
                5, 28,  5, 28, 29, 10, 29, 23,  5, 28,  5, 28, 31, 11, 31, 32,
                3,  4,  3,  4, 15, 40, 15, 20,  3,  4,  3,  4, 15, 40, 15, 20,
                2, 30,  2, 30,  9, 46,  9, 22,  2, 30,  2, 30, 14, 44, 14,  6,
                39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24,
                38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25,
                39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24,
                38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25,
                3,  0,  3,  0, 15, 42, 15, 12,  3,  0,  3,  0, 15, 42, 15, 12,
                5,  8,  5,  8, 29, 35, 29, 33,  5,  8,  5,  8, 31, 34, 31,  7,
                3,  0,  3,  0, 15, 42, 15, 12,  3,  0,  3,  0, 15, 42, 15, 12,
                2,  1,  2,  1,  9, 45,  9, 19,  2,  1,  2,  1, 14, 18, 14, 13
        };

        @Override
        public void handleItem(Building source, Item item) {
            lastItemSource = source;
            current = item;
            super.handleItem(source, item);
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return !items.any();
        }

        @Override
        public float rotdeg() {
            return (float) (this.rotation * 90);
        }

        @Override
        public void draw() {
            float rotation = this.rotdeg();

            Draw.z(Layer.blockUnder);
            if (current != null) {
                Draw.z(Layer.blockUnder + 0.1f);
                Draw.color();
                Draw.scl();
                Draw.rect(current.fullIcon, x, y, itemSize, itemSize);
            }

            drawAt(x, y, blendbits, rotation, SliceMode.none);
            Draw.reset();
        }

        boolean validBuilding(Building dest, Item item) {
            if (item == null || dest == null || dest.team != this.team) return false;

            // A Heart is the Graphite sink for Vesicle/Blob production; never strand
            // unrelated ores there. Other consumers decide through acceptItem.
            if (dest instanceof CausticHeart.HeartBuilding && item != Items.graphite) return false;

            return dest.acceptItem(this, item);
        }

        @Override
        public void growCord(Block block) {
            if (Vars.net != null && Vars.net.client()) {
                grow = false;
                return;
            }
            if (nextCordGrowthTime >= 0f && Time.time < nextCordGrowthTime) {
                grow = false;
                return;
            }

            float pressureScale = connected
                    ? Mathf.clamp(vascularPressure, 0.75f, 1.35f)
                    : 1f;
            nextCordGrowthTime = Time.time + cordGrowthInterval / pressureScale;

            Tile origin = tile;
            if (origin == null || origin == Vars.emptyTile || Vars.world == null) {
                grow = false;
                return;
            }

            // Only the growth front (a cord with at most one friendly cardinal Neoplasm
            // neighbor) extends every pulse. Straight interior segments occasionally
            // sprout a side branch into open space; 3-way+ junctions never sprout a 4th
            // stub, preventing veins from filling gaps and merging into solid clumps.
            int adj = adjacentNeoplasm(origin);
            boolean tip = adj <= 1;
            if (!tip) {
                if (adj >= 3 || !Mathf.chance(sideBranchChance)) {
                    super.growCord(block);
                    return;
                }
            }

            growRestart++;

            // Try the current objective first, then the other valid colony targets.
            // The flowfield step only supplies a preferred heading; the actual cardinal
            // tile is chosen below with clearance rules so separate veins fan out cleanly.
            int requestedTask = task == 0 ? PathfinderExtended.fieldVent : task;
            int[] routeTasks = {
                    requestedTask,
                    PathfinderExtended.fieldVent,
                    PathfinderExtended.fieldOres,
                    Pathfinder.fieldCore
            };
            Tile next = null;
            int selectedTask = requestedTask;
            for (int i = 0; i < routeTasks.length; i++) {
                int routeTask = routeTasks[i];
                boolean duplicate = false;
                for (int j = 0; j < i; j++) {
                    if (routeTasks[j] == routeTask) {
                        duplicate = true;
                        break;
                    }
                }
                if (duplicate) continue;

                Tile candidate = pathfind(routeTask);
                if (candidate != null && candidate != origin) {
                    next = candidate;
                    selectedTask = routeTask;
                    break;
                }
            }
            task = selectedTask;

            // Flowfields can legitimately have no targets on small/custom maps;
            // keep following the vein's own heading so cords still spread out.
            Point2 forward = Geometry.d4[Mathf.mod(facingRot, 4)];
            float headingX = next != null ? next.x - origin.x : forward.x;
            float headingY = next != null ? next.y - origin.y : forward.y;
            float headingLen = Mathf.len(headingX, headingY);
            if (headingLen > 0.001f) {
                headingX /= headingLen;
                headingY /= headingLen;
            }

            // Tips prefer wide clearance and fall back to a 1-tile gap in narrow
            // corridors so they never stall. Side branches always require open space.
            int[] clearances = tip ? new int[]{branchClearance, 1} : new int[]{branchClearance};
            int best = -1, second = -1;
            for (int clearance : clearances) {
                float bestScore = -Float.MAX_VALUE, secondScore = -Float.MAX_VALUE;
                best = second = -1;
                for (int dir = 0; dir < 4; dir++) {
                    Point2 d = Geometry.d4[dir];
                    Tile candidate = Vars.world.tile(origin.x + d.x, origin.y + d.y);
                    if (!openForGrowth(origin, candidate, d, clearance)) continue;

                    int crowd = crowdAhead(origin, candidate, d, 3);
                    if (!tip && crowd > 0) continue;

                    float alignment = d.x * headingX + d.y * headingY;
                    float score = alignment * 4f
                            - crowd * 2.5f
                            + Mathf.random(0f, 2.2f);
                    if (tip) {
                        if (dir == Mathf.mod(facingRot, 4)) score += 1.5f;
                        else if (dir == Mathf.mod(facingRot + 2, 4)) score -= 3f;
                    }

                    if (score > bestScore) {
                        second = best;
                        secondScore = bestScore;
                        best = dir;
                        bestScore = score;
                    } else if (score > secondScore) {
                        second = dir;
                        secondScore = score;
                    }
                }
                if (best >= 0) break;
            }

            if (best < 0) {
                super.growCord(block);
                return;
            }

            // Main growth usually keeps its objective; side branches diversify so
            // they spread toward different vents, ores, or enemy fronts.
            int childTask = tip
                    ? (Mathf.randomBoolean(0.92f) ? task : alternateTask(task))
                    : alternateTask(task);
            if (placeCord(origin, best, childTask)) growRestart = 0;

            // Occasionally fork a growing tip so the colony forms a branching web.
            if (tip && second >= 0 && Mathf.chance(tipForkChance)) {
                Point2 d = Geometry.d4[second];
                Tile fork = Vars.world.tile(origin.x + d.x, origin.y + d.y);
                if (openForGrowth(origin, fork, d, branchClearance)) {
                    placeCord(origin, second, alternateTask(task));
                }
            }

            super.growCord(block);
        }

        private boolean isFriendlyNeoplasm(Tile other) {
            return other != null && other.build instanceof NeoplasmBuilding nb && nb.team == team;
        }

        private int adjacentNeoplasm(Tile center) {
            int count = 0;
            for (Point2 d : Geometry.d4) {
                Tile other = Vars.world.tile(center.x + d.x, center.y + d.y);
                if (isFriendlyNeoplasm(other)) count++;
            }
            return count;
        }

        private boolean isFriendlyCord(Tile other) {
            return other != null && other.build instanceof CordBuild cb && cb.team == team;
        }

        /** True if placing a cord on {@code candidate} would complete a solid 2x2 square of cords. */
        private boolean wouldForm2x2(Tile candidate) {
            if (candidate == null || Vars.world == null) return false;
            int x = candidate.x, y = candidate.y;
            for (int oy = -1; oy <= 0; oy++) {
                for (int ox = -1; ox <= 0; ox++) {
                    int count = 0;
                    for (int dy = 0; dy <= 1; dy++) {
                        for (int dx = 0; dx <= 1; dx++) {
                            int tx = x + ox + dx, ty = y + oy + dy;
                            if (tx == x && ty == y) continue;
                            if (isFriendlyCord(Vars.world.tile(tx, ty))) count++;
                        }
                    }
                    if (count >= 3) return true;
                }
            }
            return false;
        }

        /**
         * Whether a new cord may be placed on {@code candidate}, which lies in
         * direction {@code d} from {@code origin}. Only the half-plane ahead of
         * the origin is inspected so the parent vein itself never blocks growth,
         * while any other friendly Neoplasm within {@code clearance} tiles does.
         */
        private boolean openForGrowth(Tile origin, Tile candidate, Point2 d, int clearance) {
            if (candidate == null || candidate.build != null
                    || CantReplace(candidate.block()) || !passable(candidate, true)) return false;
            if (wouldForm2x2(candidate)) return false;

            for (int dx = -clearance; dx <= clearance; dx++) {
                for (int dy = -clearance; dy <= clearance; dy++) {
                    if (dx == 0 && dy == 0) continue;
                    Tile other = Vars.world.tile(candidate.x + dx, candidate.y + dy);
                    if (!isFriendlyNeoplasm(other)) continue;
                    int ahead = (other.x - origin.x) * d.x + (other.y - origin.y) * d.y;
                    if (ahead >= 1) return false;
                }
            }
            return true;
        }

        /** Number of friendly Neoplasm buildings ahead of the origin around a candidate. */
        private int crowdAhead(Tile origin, Tile candidate, Point2 d, int radius) {
            int count = 0;
            for (int dx = -radius; dx <= radius; dx++) {
                for (int dy = -radius; dy <= radius; dy++) {
                    Tile other = Vars.world.tile(candidate.x + dx, candidate.y + dy);
                    if (!isFriendlyNeoplasm(other)) continue;
                    int ahead = (other.x - origin.x) * d.x + (other.y - origin.y) * d.y;
                    if (ahead >= 1) count++;
                }
            }
            return count;
        }

        private int alternateTask(int current) {
            int roll = Mathf.random(2);
            int candidate = roll == 0 ? PathfinderExtended.fieldOres
                    : (roll == 1 ? PathfinderExtended.fieldVent : Pathfinder.fieldCore);
            if (candidate == current) {
                candidate = (current == PathfinderExtended.fieldOres)
                        ? PathfinderExtended.fieldVent
                        : PathfinderExtended.fieldOres;
            }
            return candidate;
        }

        private boolean placeCord(Tile origin, int dir, int childTask) {
            if (Vars.net != null && Vars.net.client()) return false;
            Point2 d = Geometry.d4[dir];
            Tile target = Vars.world.tile(origin.x + d.x, origin.y + d.y);
            if (target == null || target.build != null || CantReplace(target.block())) return false;

            setNeoplasmBlock(target, RBlocks.cord, team, 0);
            if (target.build instanceof CordBuild cordBuild && cordBuild != this) {
                cordBuild.task = childTask;
                cordBuild.facingRot = dir;
                cordBuild.prev = this;
                return true;
            }
            return false;
        }

        /**
         * Uses Anuke's dedicated {@link Pathfinder#costNeoplasm} flowfield cost
         * so cords naturally steer through open terrain and toward enemy-occupied vents.
         */
        public Tile pathfind(int pathTarget) {
            int costType = Pathfinder.costNeoplasm;
            Tile origin = this.tile;
            if (origin != null && Vars.pathfinder != null) {
                Tile targetTile = Vars.pathfinder.getTargetTile(
                        origin,
                        Vars.pathfinder.getField(team, costType, pathTarget),
                        false
                );
                if (targetTile != null && origin != targetTile) {
                    return targetTile;
                }
            }
            return null;
        }

        @Nullable
        public Tile getClosestOre() {
            Seq<Tile> available = PathfinderExtended.Ores.copy();
            available.removeAll(ore -> ore == null || ore.build != null
                    || (!CordCanDrill.contains(ore.drop())
                    && !CordCanDrill.contains(ore.wallDrop())));
            return Geometry.findClosest(x, y, available);
        }

        @Nullable
        public Tile getClosestVent() {
            Seq<Tile> availableVents = PathfinderExtended.SteamVents.copy().removeAll(
                    t -> t == null || (t.build != null && t.build.team == team)
            );
            Tile vent = Geometry.findClosest(x, y, availableVents);
            return (vent != null && !(vent.build != null && vent.build.team == team)) ? vent : null;
        }

        /**
         * Checks the 4 cardinal neighbors for a drillable wall ore and converts a
         * clear 2x2 footprint containing this cord into a CausticDrill without
         * overwriting solid walls or non-cord buildings.
         */
        private boolean tryBuildWallDrill() {
            if (Vars.net != null && Vars.net.client()) return false;
            if (tile == null || Vars.world == null) return false;

            for (int dir = 0; dir < 4; dir++) {
                Point2 d = Geometry.d4[dir];
                Tile wall = Vars.world.tile(tile.x + d.x, tile.y + d.y);
                if (wall == null || !wall.solid()) continue;
                Item drop = wall.wallDrop();
                if (drop == null || !CordCanDrill.contains(drop)) continue;

                // Try all 2x2 drill origins that cover this cord tile (offset = 0..1 for size 2).
                int size = drill.size;
                int offset = -(size - 1) / 2;
                for (int oy = -1; oy <= 0; oy++) {
                    for (int ox = -1; ox <= 0; ox++) {
                        Tile center = Vars.world.tile(tile.x + ox, tile.y + oy);
                        if (center == null) continue;
                        if (calculateSpaces(size, center.x, center.y) < size * size) continue;

                        // Confirm this placement actually touches a drillable wall ore.
                        boolean touchesOre = false;
                        for (int r = 0; r < 4 && !touchesOre; r++) {
                            for (int i = 0; i < size; i++) {
                                drill.nearbySide(center.x, center.y, r, i, Tmp.p1);
                                Tile side = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                                if (side != null && side.solid() && side.wallDrop() != null
                                        && CordCanDrill.contains(side.wallDrop())) {
                                    touchesOre = true;
                                    break;
                                }
                            }
                        }

                        // Verify the 2x2 actually covers this cord.
                        boolean coversThis = tile.x >= center.x + offset && tile.x < center.x + offset + size
                                && tile.y >= center.y + offset && tile.y < center.y + offset + size;
                        if (touchesOre && coversThis) {
                            setNeoplasmBlock(center, RBlocks.neoplasiaDrill, team, 0);
                            return true;
                        }
                    }
                }
            }
            return false;
        }

        /**
         * Anuke's Neoplasm creep mechanic: living cords adjacent to hostile blocks
         * corrode them each heartbeat pulse (clearing player Vent/Turbine Condensers
         * occupying steam vents and eating into touching structures).
         */
        private void corrodeAdjacentEnemies() {
            if ((Vars.net != null && Vars.net.client()) || tile == null || Vars.world == null) return;
            for (int i = 0; i < 4; i++) {
                Point2 d = Geometry.d4[i];
                Tile other = Vars.world.tile(tile.x + d.x, tile.y + d.y);
                if (other == null || other.build == null) continue;
                Building enemy = other.build;
                if (enemy.team == team || enemy.team == Team.derelict || !enemy.isValid()) continue;

                enemy.damage(team, corrosionDamage);
                Fx.neoplasmSplat.at(other.worldx(), other.worldy());
                if (enemy.liquids != null && enemy.liquids.get(Liquids.water) > 0.1f) {
                    Puddles.deposit(other, Liquids.neoplasm, 10f);
                } else if (Mathf.chance(0.25f)) {
                    Puddles.deposit(other, Liquids.neoplasm, 4f);
                }
            }
        }

        @Override
        public void update() {
            super.update();
            if (tile == null || tile == Vars.emptyTile || Vars.world == null || tile.build != this) {
                networkRepairTimer = 0f;
                return;
            }

            // Reconnect isolated cord components to the nearest Heart-fed branch.
            if (grown && !NeoplasmCordNetwork.isConnected(team, tile)) {
                networkRepairTimer += delta();
                if (networkRepairTimer >= networkRepairInterval) {
                    networkRepairTimer = 0f;
                    NeoplasmCordNetwork.requestReconnect(tile, team, 24);
                }
            } else {
                networkRepairTimer = 0f;
            }

            if (Queue.size > 0) coverQueue(pipe);

            // Cycle objectives when a route is exhausted so veins stay active.
            if (growRestart >= 2) {
                if (task == PathfinderExtended.fieldVent) {
                    task = PathfinderExtended.fieldOres;
                } else if (task == PathfinderExtended.fieldOres) {
                    task = Pathfinder.fieldCore;
                } else {
                    task = PathfinderExtended.fieldVent;
                }
                growRestart = 0;
            }

            if (grown && tryBuildWallDrill()) return;
        }

        public int getTotal(Item item, int size) {
            if (tile == null || Vars.world == null || item == null) return 0;
            int total = 0;
            for (int dy = -size; dy <= size; dy++) {
                for (int dx = -size; dx <= size; dx++) {
                    Tile tileOn = Vars.world.tile(tile.x + dx, tile.y + dy);
                    if (tileOn != null && tileOn.build instanceof CordBuild cordBuild && cordBuild.team == team) {
                        total += cordBuild.items.has(item) ? 1 : 0;
                    }
                }
            }
            return total;
        }

        @Override
        public void updateBeat() {
            corrodeAdjacentEnemies();

            // If this cord is sitting on a cleared vent or drillable floor ore, convert it.
            if (tile != null && tile.floor() != null) {
                if (tile.floor().attributes.get(Attribute.steam) >= 1f) {
                    coverVent(core, pipe);
                    if (!isValid() || tile.build != this) {
                        super.updateBeat();
                        return;
                    }
                }
                if (tile.drop() != null && CordCanDrill.contains(tile.drop())) {
                    if (coverOre(drill)) {
                        super.updateBeat();
                        return;
                    }
                }
            }

            boolean cordMode = true;
            if (grow) {
                boolean hasTungsten = items.has(Items.tungsten) || getTotal(Items.tungsten, 3) >= 2;
                boolean hasBeryllium = items.has(Items.beryllium) || getTotal(Items.beryllium, 3) >= 2;
                boolean hasOxide = items.has(Items.oxide) || getTotal(Items.oxide, 3) >= 2;
                boolean hasGraphite = items.has(Items.graphite) || getTotal(Items.graphite, 3) >= 2;

                // Tungsten-fueled elite spawners (Scolopendra / Siege Crawler).
                if (cordMode && ((items.has(Items.tungsten) && left() == null && right() == null)
                        || getTotal(Items.tungsten, 3) >= 4)) {
                    Block choice = (hasGraphite && Mathf.chance(0.45f))
                            ? RBlocks.siegeCrawlerSpawner
                            : RBlocks.scolopendraSpawner;
                    if (ReplaceTo(choice)) cordMode = false;
                }

                // Beryllium-fueled pods & Oxide Vat.
                if (cordMode && ((items.has(Items.beryllium) && left() == null && right() == null)
                        || getTotal(Items.beryllium, 3) >= 5)) {
                    Block choice;
                    if (hasTungsten && Mathf.chance(0.32f)) choice = RBlocks.scolopendraSpawner;
                    else if (Mathf.chance(0.42f)) choice = RBlocks.renaleSpawner;
                    else if (Mathf.chance(0.45f)) choice = RBlocks.walkySpawner;
                    else choice = RBlocks.oxideCrafter;
                    if (ReplaceTo(choice)) cordMode = false;
                }

                // Graphite-fueled pods (Polyctenid / Siege Crawler / Mule / Squid).
                if (cordMode && ((items.has(Items.graphite) && left() == null && right() == null)
                        || getTotal(Items.graphite, 3) >= 5)) {
                    Block choice;
                    if (hasOxide && hasBeryllium && Mathf.chance(0.28f)) choice = RBlocks.polyctenidSpawner;
                    else if (hasTungsten && Mathf.chance(0.18f)) choice = RBlocks.siegeCrawlerSpawner;
                    else if (Mathf.randomBoolean(0.5f)) choice = RBlocks.muleSpawner;
                    else choice = RBlocks.squidSpawner;
                    if (ReplaceTo(choice)) cordMode = false;
                }

                // Oxide-fueled pods (Mycelid / Spore Carrier / Hydroclast).
                if (cordMode && ((items.has(Items.oxide) && left() == null && right() == null)
                        || getTotal(Items.oxide, 3) >= 5)) {
                    Block choice;
                    if (Mathf.chance(0.30f)) choice = RBlocks.mycelidSpawner;
                    else if (Mathf.chance(0.12f)) choice = RBlocks.sporeCarrierSpawner;
                    else choice = RBlocks.hydroBomberSpawner;
                    if (ReplaceTo(choice)) cordMode = false;
                }

                // Defensive mine near approaching ground enemies.
                if (cordMode && (Units.closestEnemy(team, x, y, 220f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null)) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 60f, b -> b.block == RBlocks.neoplasiaBomb) != null;
                    if (!tooClose && left() == null && right() == null) {
                        if (ReplaceTo(RBlocks.neoplasiaBomb)) cordMode = false;
                    }
                }

                // Long-range Pore Missile Nest against artillery / long-range turrets.
                if (cordMode && (
                        Units.closestEnemy(team, x, y, 440f, u -> u.type.killable && u.type.hittable && u.range() > 240f) != null
                                || Units.findEnemyTile(team, x, y, 440f, b -> b.isValid()
                                && b instanceof Turret.TurretBuild turretBuild && turretBuild.range() >= 200f) != null
                )) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 440f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.pore) != null;
                    if (!tooClose && ReplaceTo(RBlocks.pore)) {
                        cordMode = false;
                    }
                }

                // Medium-range Bloom Spitter.
                if (cordMode && (
                        Units.closestEnemy(team, x, y, 140f, u -> u.type.killable && u.type.hittable && u.range() > 100f) != null
                                || Units.findEnemyTile(team, x, y, 140f, b -> b.isValid()
                                && b instanceof Turret.TurretBuild turretBuild && turretBuild.range() >= 80f) != null
                )) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 120f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.bloom) != null;
                    if (!tooClose && ReplaceTo(RBlocks.bloom)) {
                        cordMode = false;
                    }
                }

                // Close-range Tole Spitter.
                if (cordMode && (
                        Units.closestEnemy(team, x, y, 60f, u -> u.type.killable && u.type.hittable) != null
                                || Units.findEnemyTile(team, x, y, 60f, b -> b.isValid()
                                && b instanceof Turret.TurretBuild turretBuild && turretBuild.range() >= 30f) != null
                )) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 48f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.tole) != null;
                    if (!tooClose && ReplaceTo(RBlocks.tole)) {
                        cordMode = false;
                    }
                }

                if (cordMode) growCord(RBlocks.cord);
            }
            super.updateBeat();
        }

        @Override
        public void updateAfterBeat() {
            if (Vars.net != null && Vars.net.client()) return;
            Item item = items.first();
            if (item == null) {
                current = null;
                return;
            }

            // 1. Route directly through the connected vascular network toward Hearts
            //    (Graphite), Spawners, and Oxide Vats via bounded BFS.
            if (NeoplasmResourceRouter.update(this)) return;

            // 2. No consumer currently needs this item: move it outward along the vein
            //    without immediate backtracking so materials reach frontier growth tips.
            Seq<NeoplasmBuilding> outwardCords = new Seq<>(4);
            Seq<NeoplasmBuilding> otherCords = new Seq<>(4);

            for (Building nearby : proximity) {
                NeoplasmBuilding destination = getNeoplasm(nearby);
                if (destination == null || destination == this || nearby == lastItemSource
                        || !validBuilding(destination, item)) continue;

                if (destination instanceof CordBuild cord && connected && cord.connected
                        && cord.hopDistance > hopDistance) {
                    if (!outwardCords.contains(destination, true)) outwardCords.add(destination);
                } else {
                    if (!otherCords.contains(destination, true)) otherCords.add(destination);
                }
            }

            Seq<NeoplasmBuilding> candidates = !outwardCords.isEmpty() ? outwardCords : otherCords;

            // True dead-end fallback: only backtrack when no other legal neighbor exists.
            if (candidates.isEmpty()) {
                for (Building nearby : proximity) {
                    NeoplasmBuilding destination = getNeoplasm(nearby);
                    if (destination != null && destination != this
                            && validBuilding(destination, item)
                            && !otherCords.contains(destination, true)) {
                        otherCords.add(destination);
                    }
                }
                candidates = otherCords;
            }

            if (candidates.isEmpty()) return;

            NeoplasmBuilding destination = candidates.get(Mathf.random(candidates.size - 1));
            if (!validBuilding(destination, item)) return;

            current = null;
            items.remove(item, 1);
            destination.handleItem(this, item);
            if (items.any()) current = items.first();
        }

        public void coverQueue(Block cordPlacement) {
            if (Vars.net != null && Vars.net.client()) {
                Queue.clear();
                return;
            }
            for (int i = Queue.size - 1; i >= 0; i--) {
                Tile queued = Queue.get(i);
                if (queued == null || Vars.world == null
                        || Vars.world.tile(queued.x, queued.y) != queued) {
                    Queue.remove(i);
                    continue;
                }

                if (queued.build == null && passable(queued, true) && !wouldForm2x2(queued)) {
                    setNeoplasmBlock(queued, cordPlacement, team, rotation);
                }
                Queue.remove(i);
            }
        }

        @Override
        public void death() {
            if (current != null) {
                current = null;
                items.clear();
            }
            super.death();
        }

        @Override
        public Building back() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4(this.facingRot + 2).x * trns, Geometry.d4(this.facingRot + 2).y * trns);
        }

        public Tile backTile() {
            int trns = this.block.size / 2 + 1;
            return this.nearbyXY(Geometry.d4(this.facingRot + 2).x * trns, Geometry.d4(this.facingRot + 2).y * trns);
        }

        @Override
        public Building right() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4(this.facingRot + 3).x * trns, Geometry.d4(this.facingRot + 3).y * trns);
        }

        @Override
        public Building left() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4(this.facingRot + 1).x * trns, Geometry.d4(this.facingRot + 1).y * trns);
        }

        @Override
        public Building front() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4(this.facingRot).x * trns, Geometry.d4(this.facingRot).y * trns);
        }

        @Override
        public void takeBlood() {
            if (liquids == null) return;
            NeoplasmBuilding behind = getNeoplasm(back());
            if (behind != null && liquids.get(blood) < liquidCapacity) {
                moveFromLiquid(behind, blood);
            }

            NeoplasmBuilding left = getNeoplasm(left());
            if (left != null && liquids.get(blood) < liquidCapacity) {
                moveFromLiquid(left, blood);
            }

            NeoplasmBuilding right = getNeoplasm(right());
            if (right != null && liquids.get(blood) < liquidCapacity) {
                moveFromLiquid(right, blood);
            }
        }

        private TextureRegion regionForBits(int bits) {
            if (tiles != null && bits >= 0 && bits < tiles.length && tiles[bits] != null) {
                return tiles[bits];
            }
            return Core.atlas.find(name + "-" + bits);
        }

        protected void drawAt(float x, float y, int bits, float rotation, Autotiler.SliceMode slice) {
            Draw.z(Layer.blockUnder);

            TextureRegion textureRegion = sliced(regionForBits(bits), slice);
            // Compute pulse tint BEFORE packing vertex color, clamped so negative growth beat never corrupts RGB.
            cordTint.set(1f, 1f, 1f, 1f).lerp(beatColor, Mathf.clamp(beat - 1f));
            Draw.color(cordTint);
            float color = cordTint.toFloatBits();

            float xs = (xscl > 0) ? xscl + (beat - 1f) : xscl - (beat - 1f);
            float ys = (yscl > 0) ? yscl + (beat - 1f) : yscl - (beat - 1f);
            float w = (float) textureRegion.width * textureRegion.scl() * xs;
            float h = (float) textureRegion.height * textureRegion.scl() * -ys;
            float u = textureRegion.u, u2 = textureRegion.u2;
            float v = textureRegion.v, v2 = textureRegion.v2;
            float x0 = x - w / 2f;
            float y0 = y - h / 2f;

            boolean flipY = !(facingRot == 1);
            boolean flipX = !(facingRot == 3);

            float stretchFactor = 6f;
            Building f = front(), b = back(), l = left(), r = right();
            float stretchFront = (f instanceof NeoplasmBuilding neo && neo.team == team ? Math.max(0f, neo.beat - 1f) : 0f) * stretchFactor;
            float stretchBack = (b instanceof NeoplasmBuilding neo && neo.team == team ? Math.max(0f, neo.beat - 1f) : 0f) * stretchFactor;
            float stretchLeft = (l instanceof NeoplasmBuilding neo && neo.team == team ? Math.max(0f, neo.beat - 1f) : 0f) * stretchFactor;
            float stretchRight = (r instanceof NeoplasmBuilding neo && neo.team == team ? Math.max(0f, neo.beat - 1f) : 0f) * stretchFactor;

            boolean hasF = f instanceof NeoplasmBuilding && f.team == team;
            boolean hasB = b instanceof NeoplasmBuilding && b.team == team;
            boolean hasL = l instanceof NeoplasmBuilding && l.team == team;
            boolean hasR = r instanceof NeoplasmBuilding && r.team == team;

            float[] vertices = {
                    // bottom-left
                    x0 - ((hasL && !flipX) ? stretchLeft : (hasR && flipX) ? stretchRight : 0f),
                    y0 + ((hasB && !flipY) ? stretchBack : (hasF && flipY) ? stretchFront : 0f),
                    color, u, v, 0f,

                    // bottom-right
                    x0 + w + ((hasL && !flipX) ? stretchLeft : (hasR && flipX) ? stretchRight : 0f),
                    y0 + ((hasF && !flipY) ? stretchFront : (hasB && flipY) ? stretchBack : 0f),
                    color, u2, v, 0f,

                    // top-right
                    x0 + w + ((hasR && !flipX) ? stretchRight : (hasL && flipX) ? stretchLeft : 0f),
                    y0 + h - ((hasF && !flipY) ? stretchFront : (hasB && flipY) ? stretchBack : 0f),
                    color, u2, v2, 0f,

                    // top-left
                    x0 - ((hasR && !flipX) ? stretchRight : (hasL && flipX) ? stretchLeft : 0f),
                    y0 + h - ((hasB && !flipY) ? stretchBack : (hasF && flipY) ? stretchFront : 0f),
                    color, u, v2, 0f
            };
            Draw.vert(textureRegion.texture, vertices, 0, vertices.length);

            Draw.color();
            Draw.scl();
        }

        @Override
        public void onProximityUpdate() {
            super.onProximityUpdate();
            if (Vars.world == null || tile == null) return;

            int bit = 0;
            for (int i = 0; i < 8; i++) {
                Tile mask = Vars.world.tile(tile.x + Geometry.d8(i).x, tile.y + Geometry.d8(i).y);
                if (mask != null && mask.build instanceof NeoplasmBuilding neoplasmBuilding
                        && neoplasmBuilding.team == team) {
                    bit |= 1 << i;
                    // Do not reset a Cardius Heart's pulse timer whenever a nearby cord updates.
                    if (!neoplasmBuilding.isSource()) {
                        neoplasmBuilding.ready = neoplasmBuilding.alreadyBeat = neoplasmBuilding.grow = false;
                        neoplasmBuilding.beatTimer = 0f;
                    }
                }
            }

            blendbits = bitmask[bit];
            xscl = 1;
            yscl = 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);

            write.i(facingRot);
            write.i(task);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);

            facingRot = read.i();
            task = read.i();
            current = items != null && items.any() ? items.first() : null;
        }
    }
}
