package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import arc.math.geom.*;
import arc.struct.Seq;
import arc.util.*;
import arc.util.io.*;
import classicMod.content.RBlocks;
import classicMod.library.ai.*;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.content.*;
import mindustry.entities.Units;
import mindustry.gen.Building;
import mindustry.graphics.Layer;
import mindustry.type.Item;
import mindustry.world.*;
import mindustry.world.blocks.Autotiler;
import mindustry.world.blocks.defense.turrets.Turret;

import static classicMod.content.RVars.*;
import static mindustry.Vars.itemSize;

public class CausticCord extends NeoplasmBlock implements Autotiler {

    public TextureRegion[] tiles = new TextureRegion[47];

    public CausticCord(String name) {
        super(name);

        isCord = true;
        hasItems = true;
        itemCapacity = 1;

        solid = false;
        destructible = true;
        conveyorPlacement = true;
        underBullets = true;
    }

    @Override
    public void load() {
        super.load();
        tiles = new TextureRegion[47];
        for (int i = 0; i < tiles.length; i++) {
            tiles[i] = Core.atlas.find(name + "-" + i);
        }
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

        int facingRot = 1;
        public float progress;
        public Seq<Integer> ignorePath = new Seq<>();
        public int retry = 0, growRestart = 0;

        public Seq<Tile> Queue = new Seq<>();

        @Nullable
        public Item current;
        @Nullable
        public Building lastItemSource;
        public int blendbits;
        public int xscl = 1;
        public int yscl = 1;

        public int task = -1;

        @Nullable
        public CordBuild prev;

        private final float[] quadVertices = new float[24];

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
            current = item;
            lastItemSource = source;
            super.handleItem(source, item);
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return !items.any() && current == null;
        }

        @Override
        public float rotdeg() {
            return rotation * 90f;
        }

        @Override
        public void draw() {
            float rotation = this.rotdeg();

            drawAt(x, y, blendbits, rotation, SliceMode.none);

            if (current != null) {
                Draw.z(Layer.blockUnder + 0.1f);
                Draw.color();
                Draw.scl();
                Draw.rect(current.fullIcon, x, y, itemSize, itemSize);
            }

            Draw.reset();
        }

        boolean validBuilding(Building dest, Item item) {
            if (item == null || dest == null) return false;
            return dest.acceptItem(this, item) && dest.team == this.team;
        }

        private int countAdjacentOwnCords(Tile target) {
            int count = 0;
            for (int d = 0; d < 4; d++) {
                Tile adj = target.nearby(d);
                if (adj != null && adj.build instanceof CordBuild && adj.build.team == team) {
                    count++;
                }
            }
            return count;
        }

        private int countNearbyOwnCords(Tile target, int radius) {
            int count = 0;
            for (int dy = -radius; dy <= radius; dy++) {
                for (int dx = -radius; dx <= radius; dx++) {
                    if (dx == 0 && dy == 0) continue;
                    Tile other = Vars.world.tile(target.x + dx, target.y + dy);
                    if (other != null && other.build instanceof CordBuild && other.build.team == team) {
                        count++;
                    }
                }
            }
            return count;
        }

        private boolean canGrowInto(Tile target, boolean allowJunctionMerge) {
            if (target == null || target == this.tile) return false;
            if (!passable(target, true) || CantReplace(target.block())) return false;
            if (wouldForm2x2Cord(target)) return false;

            int adjCords = countAdjacentOwnCords(target);
            // A normal extending tendril only touches its parent cord (adjCords == 1),
            // preventing parallel double-wide clumps while allowing clean T-branches.
            return allowJunctionMerge ? adjCords <= 2 : adjCords <= 1;
        }

        private boolean hasNearbyConsumer(Item item, float range) {
            for (int i = 0; i < 4; i++) {
                NeoplasmBuilding adj = getNeoplasm(nearby(i));
                if (adj != null && !(adj instanceof CordBuild) && validBuilding(adj, item)) {
                    return true;
                }
            }
            return Units.closestBuilding(team, x, y, range, b ->
                    b instanceof NeoplasmBuilding nb && !(nb instanceof CordBuild) && nb.acceptItem(this, item)) != null;
        }

        private int alternateTask(int currentTask) {
            if (currentTask == PathfinderCustom.fieldVent) {
                return Mathf.randomBoolean() ? PathfinderCustom.fieldOres : PathfinderCustom.fieldCore;
            }
            if (currentTask == PathfinderCustom.fieldOres) {
                return Mathf.randomBoolean() ? PathfinderCustom.fieldCore : PathfinderCustom.fieldVent;
            }
            return Mathf.randomBoolean() ? PathfinderCustom.fieldVent : PathfinderCustom.fieldOres;
        }

        private int flowCost(PathfinderCustom.Flowfield field, Tile target) {
            if (field == null || target == null) return Integer.MAX_VALUE;
            int w = field.weightAt(target);
            return w < 0 ? Integer.MAX_VALUE : w;
        }

        @Nullable
        private Tile pickSpreadTile(int currentTask, boolean branching) {
            PathfinderCustom.Flowfield field = pathfinderCustom != null
                    ? pathfinderCustom.getField(team, PathfinderCustom.costNeoplasm, currentTask)
                    : null;

            if (!branching) {
                Tile preferred = pathfind(currentTask);
                if (canGrowInto(preferred, false)) {
                    int rot = this.tile.relativeTo(preferred);
                    if (rot >= 0) {
                        Tile nearRight = preferred.nearby(Mathf.mod(rot + 1, 4));
                        Tile nearLeft = preferred.nearby(Mathf.mod(rot - 1, 4));
                        if (passable(nearRight, false) && passable(nearLeft, false)) {
                            return preferred;
                        }
                    }
                }
            }

            // Score all 4 cardinal neighbors so cords branch cleanly around obstacles and spread outward.
            Tile best = null;
            float bestScore = Float.MAX_VALUE;
            int selfCost = flowCost(field, this.tile);
            int startDir = Mathf.random(0, 3);

            for (int i = 0; i < 4; i++) {
                int dir = (startDir + i) & 3;
                Tile candidate = this.tile.nearby(dir);
                if (!canGrowInto(candidate, false)) continue;

                int localDensity = countNearbyOwnCords(candidate, 2);
                // When branching off an existing line, only branch into genuinely open space
                // so tendrils stay distinct instead of tangling into a dense maze.
                if (branching && localDensity > 4) continue;

                int cCost = flowCost(field, candidate);

                float score = 0f;
                if (cCost != Integer.MAX_VALUE && selfCost != Integer.MAX_VALUE) {
                    score += (cCost - selfCost) * 2.5f;
                } else if (cCost == Integer.MAX_VALUE) {
                    score += 8f;
                }

                // Strongly prefer spreading into open territory with fewer nearby cords.
                score += localDensity * 4.5f;
                if (!branching && dir == facingRot) score -= 1.2f;
                if (branching && dir != facingRot && dir != Mathf.mod(facingRot + 2, 4)) score -= 2.0f;
                score += Mathf.random(0f, 1.5f);

                if (score < bestScore) {
                    bestScore = score;
                    best = candidate;
                }
            }

            return best;
        }

        @Override
        public void growCord(Block block) {
            retry++;
            growRestart++;

            int ownNeoplasmNeighbors = 0;
            boolean hasForwardChild = false;
            for (int a = 0; a < 4; a++) {
                int dir = Mathf.mod(facingRot + a, 4);
                Tile man = this.tile.nearby(dir);
                if (man != null && man.build instanceof NeoplasmBuilding && man.build.team == team) {
                    ownNeoplasmNeighbors++;
                    if (backTile() != null && backTile() != man) {
                        retry = 0;
                        hasForwardChild = true;
                    }
                }
            }

            if (task < PathfinderCustom.fieldCore || task > PathfinderCustom.fieldOres) {
                task = PathfinderCustom.fieldVent;
            }

            // Already-extended interior cords occasionally sprout a clean side branch into open space.
            boolean branching = hasForwardChild;
            if (branching) {
                if (ownNeoplasmNeighbors >= 3 || !Mathf.chance(0.08f)) {
                    super.growCord(block);
                    return;
                }
            }

            int chosenTask = branching ? alternateTask(task) : task;
            Tile next = pickSpreadTile(chosenTask, branching);

            if (next != null) {
                int rot = this.tile.relativeTo(next);
                if (rot < 0) rot = outwardDirection(this.tile, next);
                next.setBlock(RBlocks.cord, team);
                if (next.build instanceof CordBuild cordBuild) {
                    cordBuild.task = branching
                            ? chosenTask
                            : (Mathf.randomBoolean(0.92f) ? chosenTask : alternateTask(chosenTask));
                    cordBuild.facingRot = rot;
                    cordBuild.prev = this;
                }
                growRestart = 0;
            }
            super.growCord(block);
        }

        public Tile pathfind(int pathTarget) {
            if (pathfinderCustom == null || this.tile == null) return null;
            int costType = PathfinderCustom.costNeoplasm;
            Tile targetTile = pathfinderCustom.getTargetTileD4(this.tile, pathfinderCustom.getField(team, costType, pathTarget));
            if (targetTile != null && this.tile != targetTile) {
                return targetTile;
            }
            return null;
        }

        @Override
        public void update() {
            super.update();
            if (!isValid() || tile == null || tile.build != this) return;

            if (back() instanceof NeoplasmBuilding neoplasmBuilding && neoplasmBuilding.team == team) {
                if (neoplasmBuilding.reset) {
                    reset = true;
                }
            }
            if (Queue.size > 0) coverQueue(pipe);

            if (growRestart >= 2) {
                if (task == PathfinderCustom.fieldVent) {
                    task = PathfinderCustom.fieldOres;
                    growRestart = 0;
                } else if (task == PathfinderCustom.fieldOres) {
                    task = PathfinderCustom.fieldCore;
                    growRestart = 0;
                } else {
                    task = PathfinderCustom.fieldVent;
                    growRestart = 0;
                }
            }

            // Check adjacent wall deposits around this cord (using this cord's own tile for footprint checks).
            if (grown) {
                for (int d = 0; d < 4; d++) {
                    int dir = Mathf.mod(facingRot + d, 4);
                    Tile wall = tile.nearby(dir);
                    if (wall != null && wall.solid()) {
                        Item drop = wall.wallDrop();
                        if (drop != null && CordCanDrill.contains(drop)) {
                            boolean nearbyDrill = Units.closestBuilding(team, x, y, 24f, b -> b.block == RBlocks.neoplasiaDrill) != null;
                            if (!nearbyDrill && ReplaceTo(RBlocks.neoplasiaDrill)) {
                                return;
                            }
                        }
                    }
                }
            }
        }

        public int getTotal(Item item, int size) {
            int total = 0;
            for (int dy = -size; dy <= size; dy++) {
                for (int dx = -size; dx <= size; dx++) {
                    Tile tileOn = Vars.world.tile(tile.x + dx, tile.y + dy);
                    if (tileOn != null && tileOn.build instanceof CordBuild cordBuild && cordBuild.team == team) {
                        if (cordBuild.items.has(item)) total++;
                    }
                }
            }
            return total;
        }

        @Override
        public void updateBeat() {
            boolean cordMode = true;
            if (grow && !reset) {
                if (((items.has(Items.beryllium) && left() == null && right() == null)
                        || (getTotal(Items.beryllium, 3) >= 3))
                        && !hasNearbyConsumer(Items.beryllium, 40f)) {
                    Block choice = Mathf.chance(0.5f) ? RBlocks.renaleSpawner
                            : (Mathf.chance(0.5f) ? RBlocks.walkySpawner : RBlocks.oxideCrafter);
                    if (ReplaceTo(choice)) {
                        super.updateBeat();
                        return;
                    }
                    cordMode = false;
                }

                if (((items.has(Items.graphite) && left() == null && right() == null)
                        || (getTotal(Items.graphite, 3) >= 3))
                        && !hasNearbyConsumer(Items.graphite, 40f)) {
                    Block choice = Mathf.chance(0.5f) ? RBlocks.muleSpawner : RBlocks.squidSpawner;
                    if (ReplaceTo(choice)) {
                        super.updateBeat();
                        return;
                    }
                    cordMode = false;
                }

                if (((items.has(Items.oxide) && left() == null && right() == null)
                        || (getTotal(Items.oxide, 3) >= 3))
                        && !hasNearbyConsumer(Items.oxide, 40f)) {
                    if (ReplaceTo(RBlocks.hydroBomberSpawner)) {
                        super.updateBeat();
                        return;
                    }
                    cordMode = false;
                }

                if (Units.closestEnemy(team, x, y, 220f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 60f, b -> b.block == RBlocks.neoplasiaBomb) != null;
                    if (!tooClose && left() == null && right() == null) {
                        if (ReplaceTo(RBlocks.neoplasiaBomb)) {
                            super.updateBeat();
                            return;
                        }
                        cordMode = false;
                    }
                }

                if (Units.closestEnemy(team, x, y, 640f, u -> u.type.killable && u.type.hittable) != null
                        || Units.findEnemyTile(team, x, y, 640f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 240f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.pore) != null;
                    if (!tooClose) {
                        if (ReplaceTo(RBlocks.pore)) {
                            super.updateBeat();
                            return;
                        }
                        cordMode = false;
                    }
                }

                if (Units.closestEnemy(team, x, y, 120f, u -> u.type.killable && u.type.hittable) != null
                        || Units.findEnemyTile(team, x, y, 140f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 115f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.bloom) != null;
                    if (!tooClose) {
                        if (ReplaceTo(RBlocks.bloom)) {
                            super.updateBeat();
                            return;
                        }
                        cordMode = false;
                    }
                }

                if (Units.closestEnemy(team, x, y, 30f, u -> u.type.killable && u.type.hittable) != null
                        || Units.findEnemyTile(team, x, y, 30f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null) {
                    boolean tooClose = Units.closestBuilding(team, x, y, 15f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.tole) != null;
                    if (!tooClose) {
                        if (ReplaceTo(RBlocks.tole)) {
                            super.updateBeat();
                            return;
                        }
                        cordMode = false;
                    }
                }

                if (cordMode) growCord(RBlocks.cord);
            }
            if (reset) {
                ready = alreadyBeat = grow = false;
                beatTimer = 0f;
                reset = false;
            }
            super.updateBeat();
        }

        @Override
        public void updateAfterBeat() {
            Item item = current != null ? current : items.first();
            if (item == null) {
                current = null;
                return;
            }

            Seq<NeoplasmBuilding> consumers = new Seq<>(4);
            Seq<NeoplasmBuilding> forwardCords = new Seq<>(4);
            NeoplasmBuilding fallback = null;

            for (int i = 0; i < 4; i++) {
                NeoplasmBuilding dest = getNeoplasm(nearby(Mathf.mod(facingRot + i, 4)));
                if (!validBuilding(dest, item)) continue;

                if (!(dest instanceof CordBuild)) {
                    consumers.add(dest);
                } else if (dest != lastItemSource) {
                    forwardCords.add(dest);
                } else {
                    fallback = dest;
                }
            }

            Building dest = null;
            if (consumers.size > 0) {
                dest = consumers.get(Mathf.random(0, consumers.size - 1));
            } else if (forwardCords.size > 0) {
                dest = forwardCords.get(Mathf.random(0, forwardCords.size - 1));
            } else if (fallback != null) {
                dest = fallback;
            }

            if (dest != null && validBuilding(dest, item)) {
                current = null;
                lastItemSource = null;
                items.clear();
                dest.handleItem(this, item);
            }
        }

        public void coverQueue(Block cordPlacement) {
            for (int i = Queue.size - 1; i >= 0; i--) {
                Tile target = Queue.get(i);
                if (target == null) {
                    Queue.remove(i);
                    continue;
                }
                if (target.build == null && !CantReplace(target.block()) && passable(target, true) && !wouldForm2x2Cord(target)) {
                    target.setBlock(cordPlacement, team, 0);
                    Queue.remove(i);
                } else if (target.build instanceof CordBuild) {
                    Queue.remove(i);
                }
            }
        }

        @Override
        public void death() {
            if (current != null) {
                current = null;
                lastItemSource = null;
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

        protected void drawAt(float x, float y, int bits, float rotation, Autotiler.SliceMode slice) {
            Draw.z(Layer.blockUnder);

            int safeBits = Mathf.clamp(bits, 0, tiles.length - 1);
            TextureRegion baseRegion = (tiles[safeBits] != null && tiles[safeBits].found())
                    ? tiles[safeBits]
                    : Core.atlas.find(name + "-" + safeBits);
            TextureRegion textureRegion = sliced(baseRegion, slice);

            // Compute beat pulse color BEFORE packing vertex float bits so cords actually tint on beat.
            float color = Tmp.c1.set(Color.white).lerp(beatColor, Mathf.clamp(beat - 1f)).toFloatBits();

            float xs = (xscl > 0) ? xscl + ((beat - 1f)) : xscl - ((beat - 1f));
            float ys = (yscl > 0) ? yscl + ((beat - 1f)) : yscl - ((beat - 1f));
            float w = textureRegion.width * textureRegion.scl() * xs;
            float h = textureRegion.height * textureRegion.scl() * -ys;
            float u = textureRegion.u, u2 = textureRegion.u2;
            float v = textureRegion.v, v2 = textureRegion.v2;
            float x0 = x - w / 2f;
            float y0 = y - h / 2f;

            boolean flipY = !(facingRot == 1);
            boolean flipX = !(facingRot == 3);

            float stretchFactor = 6f;
            float stretchFront = (front() instanceof NeoplasmBuilding neo ? (neo.beat - 1f) : 0f) * stretchFactor;
            float stretchBack = (back() instanceof NeoplasmBuilding neo ? (neo.beat - 1f) : 0f) * stretchFactor;
            float stretchLeft = (left() instanceof NeoplasmBuilding neo ? (neo.beat - 1f) : 0f) * stretchFactor;
            float stretchRight = (right() instanceof NeoplasmBuilding neo ? (neo.beat - 1f) : 0f) * stretchFactor;

            boolean hasLeft = left() instanceof NeoplasmBuilding;
            boolean hasRight = right() instanceof NeoplasmBuilding;
            boolean hasFront = front() instanceof NeoplasmBuilding;
            boolean hasBack = back() instanceof NeoplasmBuilding;

            float[] vertices = quadVertices;
            // bottom-left
            vertices[0] = x0 - ((hasLeft && !flipX) ? stretchLeft : (hasRight && flipX) ? stretchRight : 0f);
            vertices[1] = y0 + ((hasBack && !flipY) ? stretchBack : (hasFront && flipY) ? stretchFront : 0f);
            vertices[2] = color;
            vertices[3] = u;
            vertices[4] = v;
            vertices[5] = 0f;

            // bottom-right
            vertices[6] = x0 + w + ((hasLeft && !flipX) ? stretchLeft : (hasRight && flipX) ? stretchRight : 0f);
            vertices[7] = y0 + ((hasFront && !flipY) ? stretchFront : (hasBack && flipY) ? stretchBack : 0f);
            vertices[8] = color;
            vertices[9] = u2;
            vertices[10] = v;
            vertices[11] = 0f;

            // top-right
            vertices[12] = x0 + w + ((hasRight && !flipX) ? stretchRight : (hasLeft && flipX) ? stretchLeft : 0f);
            vertices[13] = y0 + h - ((hasFront && !flipY) ? stretchFront : (hasBack && flipY) ? stretchBack : 0f);
            vertices[14] = color;
            vertices[15] = u2;
            vertices[16] = v2;
            vertices[17] = 0f;

            // top-left
            vertices[18] = x0 - ((hasRight && !flipX) ? stretchRight : (hasLeft && flipX) ? stretchLeft : 0f);
            vertices[19] = y0 + h - ((hasBack && !flipY) ? stretchBack : (hasFront && flipY) ? stretchFront : 0f);
            vertices[20] = color;
            vertices[21] = u;
            vertices[22] = v2;
            vertices[23] = 0f;

            Draw.vert(textureRegion.texture, vertices, 0, vertices.length);
            Draw.color();
            Draw.scl();
        }

        @Override
        public void onProximityUpdate() {
            super.onProximityUpdate();

            int bit = 0;
            for (int i = 0; i < 8; i++) {
                Tile neighborTile = Vars.world.tile(tile.x + Geometry.d8(i).x, tile.y + Geometry.d8(i).y);
                if (neighborTile != null && neighborTile.build instanceof NeoplasmBuilding neoplasmBuilding && neoplasmBuilding.team == team) {
                    bit |= 1 << i;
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
        }
    }
}
