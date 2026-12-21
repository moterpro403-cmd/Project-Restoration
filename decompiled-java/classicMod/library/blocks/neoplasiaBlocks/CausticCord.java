/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.graphics.Color
 *  arc.graphics.Texture
 *  arc.graphics.g2d.Draw
 *  arc.graphics.g2d.Fill
 *  arc.graphics.g2d.TextureRegion
 *  arc.math.Mathf
 *  arc.math.geom.Geometry
 *  arc.math.geom.Position
 *  arc.struct.Seq
 *  arc.util.Nullable
 *  arc.util.Time
 *  arc.util.Tmp
 *  arc.util.io.Reads
 *  arc.util.io.Writes
 *  mindustry.Vars
 *  mindustry.content.Blocks
 *  mindustry.content.Liquids
 *  mindustry.entities.Units
 *  mindustry.entities.units.UnitController
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.type.Item
 *  mindustry.world.Block
 *  mindustry.world.Tile
 *  mindustry.world.blocks.Autotiler
 *  mindustry.world.blocks.Autotiler$SliceMode
 *  mindustry.world.blocks.defense.turrets.Turret$TurretBuild
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.Texture;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.Fill;
import arc.graphics.g2d.TextureRegion;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Position;
import arc.struct.Seq;
import arc.util.Nullable;
import arc.util.Time;
import arc.util.Tmp;
import arc.util.io.Reads;
import arc.util.io.Writes;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RBlocks;
import classicMod.content.RFx;
import classicMod.content.RUnitTypes;
import classicMod.content.RVars;
import classicMod.library.ai.PathfinderCustom;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.ai.SteamHugAI;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.CausticTurret;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmBlock;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.content.Blocks;
import mindustry.content.Liquids;
import mindustry.entities.Units;
import mindustry.entities.units.UnitController;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.type.Item;
import mindustry.world.Block;
import mindustry.world.Tile;
import mindustry.world.blocks.Autotiler;
import mindustry.world.blocks.defense.turrets.Turret;
import mindustry.world.meta.BlockFlag;

public class CausticCord
extends NeoplasmBlock
implements Autotiler {
    public TextureRegion[] tiles = new TextureRegion[47];

    public CausticCord(String name) {
        super(name);
        this.isCord = true;
        this.hasItems = true;
        this.itemCapacity = 1;
        this.solid = false;
        this.destructible = true;
        this.conveyorPlacement = true;
        this.underBullets = true;
    }

    public void load() {
        super.load();
        this.tiles = new TextureRegion[47];
        for (int i = 0; i < this.tiles.length; ++i) {
            this.tiles[i] = Core.atlas.find(this.name + "-" + i);
        }
    }

    public TextureRegion[] icons() {
        return new TextureRegion[]{Core.atlas.find(this.name + "-0")};
    }

    public boolean blends(Tile tile, int rotation, int otherx, int othery, int otherrot, Block otherblock) {
        return otherblock.outputsItems() && this.blendsArmored(tile, rotation, otherx, othery, otherrot, otherblock) || this.lookingAt(tile, rotation, otherx, othery, otherblock) && otherblock.hasItems;
    }

    public class CordBuild
    extends NeoplasmBlock.NeoplasmBuilding {
        int facingRot;
        public float progress;
        public Seq<Integer> ignorePath;
        public int retry;
        public int growRestart;
        public Seq<Tile> Queue;
        @Nullable
        public Item current;
        @Nullable
        public Building lastItemSource;
        public int blendbits;
        public int xscl;
        public int yscl;
        public int task;
        private int radarTick;
        @Nullable
        public CordBuild prev;
        private final float[] quadVertices;
        int[] bitmask;

        public CordBuild() {
            super(CausticCord.this);
            this.facingRot = 1;
            this.ignorePath = new Seq();
            this.retry = 0;
            this.growRestart = 0;
            this.Queue = new Seq();
            this.xscl = 1;
            this.yscl = 1;
            this.task = -1;
            this.radarTick = -1;
            this.quadVertices = new float[24];
            this.bitmask = new int[]{39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24, 38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25, 39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24, 38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25, 3, 4, 3, 4, 15, 40, 15, 20, 3, 4, 3, 4, 15, 40, 15, 20, 5, 28, 5, 28, 29, 10, 29, 23, 5, 28, 5, 28, 31, 11, 31, 32, 3, 4, 3, 4, 15, 40, 15, 20, 3, 4, 3, 4, 15, 40, 15, 20, 2, 30, 2, 30, 9, 46, 9, 22, 2, 30, 2, 30, 14, 44, 14, 6, 39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24, 38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25, 39, 36, 39, 36, 27, 16, 27, 24, 39, 36, 39, 36, 27, 16, 27, 24, 38, 37, 38, 37, 17, 41, 17, 43, 38, 37, 38, 37, 26, 21, 26, 25, 3, 0, 3, 0, 15, 42, 15, 12, 3, 0, 3, 0, 15, 42, 15, 12, 5, 8, 5, 8, 29, 35, 29, 33, 5, 8, 5, 8, 31, 34, 31, 7, 3, 0, 3, 0, 15, 42, 15, 12, 3, 0, 3, 0, 15, 42, 15, 12, 2, 1, 2, 1, 9, 45, 9, 19, 2, 1, 2, 1, 14, 18, 14, 13};
        }

        public void handleItem(Building source, Item item) {
            this.current = item;
            this.lastItemSource = source;
            super.handleItem(source, item);
        }

        public boolean acceptItem(Building source, Item item) {
            return !this.items.any() && this.current == null;
        }

        public float rotdeg() {
            return (float)this.rotation * 90.0f;
        }

        @Override
        public void draw() {
            float rotation = this.rotdeg();
            this.drawAt(this.x, this.y, this.blendbits, rotation, Autotiler.SliceMode.none);
            if (this.current != null) {
                Color veinCol;
                Draw.z((float)29.6f);
                int tier = NeoplasmBlock.itemTier(this.current);
                float pulse = Mathf.clamp((float)(this.beat - 1.0f));
                Color color = tier == 3 ? Color.valueOf((String)"8ead44") : (tier == 2 ? Color.valueOf((String)"c370c9") : (veinCol = tier == 1 ? Color.valueOf((String)"736d66") : Color.valueOf((String)"cd6240")));
                if (this.lastItemSource != null && this.lastItemSource.isValid() && this.within((Position)this.lastItemSource, 12.0f)) {
                    float flowT = (Time.time * 0.08f + (this.tile != null ? (float)(this.tile.pos() & 7) * 0.125f : 0.0f)) % 1.0f;
                    float fx = Mathf.lerp((float)this.lastItemSource.x, (float)this.x, (float)flowT);
                    float fy = Mathf.lerp((float)this.lastItemSource.y, (float)this.y, (float)flowT);
                    Draw.color((Color)veinCol, (float)(0.36f + pulse * 0.3f));
                    Fill.circle((float)fx, (float)fy, (float)(1.35f + pulse * 0.55f));
                }
                Draw.color((Color)veinCol, (float)((tier >= 2 ? 0.34f : 0.22f) + pulse * 0.34f));
                Fill.circle((float)this.x, (float)this.y, (float)(5.0f * (tier >= 2 ? 0.58f : 0.44f) * (1.0f + pulse * 0.35f)));
                Draw.color();
                float itemScl = 5.0f * (1.0f + pulse * 0.45f);
                Draw.rect((TextureRegion)this.current.fullIcon, (float)this.x, (float)this.y, (float)itemScl, (float)itemScl);
            }
            Draw.reset();
        }

        boolean validBuilding(Building dest, Item item) {
            if (item == null || dest == null) {
                return false;
            }
            return dest.acceptItem((Building)this, item) && dest.team == this.team;
        }

        private int countAdjacentOwnCords(Tile target) {
            int count = 0;
            for (int d = 0; d < 4; ++d) {
                Tile adj = target.nearby(d);
                if (adj == null || !(adj.build instanceof CordBuild) || adj.build.team != this.team) continue;
                ++count;
            }
            return count;
        }

        private int countNearbyOwnCords(Tile target, int radius) {
            int count = 0;
            for (int dy = -radius; dy <= radius; ++dy) {
                for (int dx = -radius; dx <= radius; ++dx) {
                    Tile other;
                    if (dx == 0 && dy == 0 || (other = Vars.world.tile(target.x + dx, target.y + dy)) == null || !(other.build instanceof CordBuild) || other.build.team != this.team) continue;
                    ++count;
                }
            }
            return count;
        }

        private boolean canGrowInto(Tile target, boolean allowHealMerge) {
            if (target == null || target == this.tile) {
                return false;
            }
            if (!this.passable(target, true) || this.CantReplace(target.block())) {
                return false;
            }
            if (NeoplasmColonyManager.isCauterized(target)) {
                return false;
            }
            if (NeoplasmBlock.wouldForm2x2Cord(target)) {
                return false;
            }
            int adjCords = this.countAdjacentOwnCords(target);
            if (allowHealMerge || NeoplasmBlock.hasDrillableOreAtOrAdjacent(target)) {
                return adjCords <= 2;
            }
            return adjCords <= 1;
        }

        private boolean adjacentToHeart() {
            for (int i = 0; i < this.proximity.size; ++i) {
                if (!(this.proximity.get(i) instanceof CausticHeart.HeartBuilding)) continue;
                return true;
            }
            return false;
        }

        private boolean hasNearbyConsumer(Item item, float range) {
            for (int i = 0; i < 4; ++i) {
                NeoplasmBlock.NeoplasmBuilding adj = this.getNeoplasm(this.nearby(i));
                if (adj == null || adj instanceof CordBuild || !this.validBuilding(adj, item)) continue;
                return true;
            }
            return Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)range, b -> {
                NeoplasmBlock.NeoplasmBuilding nb;
                return b instanceof NeoplasmBlock.NeoplasmBuilding && !((nb = (NeoplasmBlock.NeoplasmBuilding)((Object)b)) instanceof CordBuild) && nb.acceptItem(this, item);
            }) != null;
        }

        private int alternateTask(int currentTask) {
            if (currentTask == 1) {
                return Mathf.randomBoolean() ? 2 : 0;
            }
            if (currentTask == 2) {
                return Mathf.randomBoolean() ? 0 : 1;
            }
            return Mathf.randomBoolean() ? 2 : 1;
        }

        private int flowCost(PathfinderCustom.Flowfield field, Tile target) {
            if (field == null || target == null) {
                return Integer.MAX_VALUE;
            }
            int w = field.weightAt(target);
            return w < 0 ? Integer.MAX_VALUE : w;
        }

        @Nullable
        private Tile pickSpreadTile(int currentTask, boolean branching) {
            Tile preferred;
            PathfinderCustom.Flowfield field;
            Tile candidate;
            int d;
            boolean avoid = NeoplasmSettings.globalDeathAvoidance;
            for (d = 0; d < 4; ++d) {
                candidate = this.tile.nearby(d);
                if (candidate == null || !NeoplasmColonyManager.isHealHint(this.team, candidate) || avoid && !(NeoplasmColonyManager.getGroundThreat(this.team, candidate) < 2.2f) || !this.canGrowInto(candidate, true)) continue;
                NeoplasmColonyManager.clearHealHint(this.team, candidate);
                RFx.arteryHeal.at(candidate.worldx(), candidate.worldy());
                return candidate;
            }
            for (d = 0; d < 4; ++d) {
                candidate = this.tile.nearby(d);
                if (candidate == null || !this.canGrowInto(candidate, false) || !NeoplasmBlock.hasDrillableOreAtOrAdjacent(candidate) || Units.closestBuilding((Team)this.team, (float)candidate.worldx(), (float)candidate.worldy(), (float)16.0f, b -> b.block == RBlocks.neoplasiaDrill) != null) continue;
                return candidate;
            }
            PathfinderCustom.Flowfield flowfield = field = RVars.pathfinderCustom != null ? RVars.pathfinderCustom.getField(this.team, 3, currentTask) : null;
            if (!branching && this.canGrowInto(preferred = this.pathfind(currentTask), false) && (!avoid || NeoplasmColonyManager.getGroundThreat(this.team, preferred) < 2.5f)) {
                return preferred;
            }
            Tile best = null;
            float bestScore = Float.MAX_VALUE;
            int selfCost = this.flowCost(field, this.tile);
            int startDir = Mathf.random((int)0, (int)3);
            for (int i = 0; i < 4; ++i) {
                int dir = startDir + i & 3;
                Tile candidate2 = this.tile.nearby(dir);
                if (!this.canGrowInto(candidate2, false)) continue;
                int localDensity = this.countNearbyOwnCords(candidate2, 2);
                if (branching && localDensity > 4 && !NeoplasmBlock.hasDrillableOreAtOrAdjacent(candidate2)) continue;
                float threat = avoid ? NeoplasmColonyManager.getGroundThreat(this.team, candidate2) : 0.0f;
                int cCost = this.flowCost(field, candidate2);
                float score = 0.0f;
                if (cCost != Integer.MAX_VALUE && selfCost != Integer.MAX_VALUE) {
                    score += (float)(cCost - selfCost) * 2.4f;
                } else if (cCost == Integer.MAX_VALUE) {
                    score += 8.0f;
                }
                if (NeoplasmBlock.hasDrillableOreAtOrAdjacent(candidate2) && Units.closestBuilding((Team)this.team, (float)candidate2.worldx(), (float)candidate2.worldy(), (float)16.0f, b -> b.block == RBlocks.neoplasiaDrill) == null) {
                    score -= 25.0f;
                }
                score += threat * 5.5f;
                score += (float)localDensity * 4.5f;
                if (!branching && dir == this.facingRot) {
                    score -= 1.2f;
                }
                if (branching && dir != this.facingRot && dir != Mathf.mod((int)(this.facingRot + 2), (int)4)) {
                    score -= 2.2f;
                }
                if (!((score += Mathf.random((float)0.0f, (float)1.4f)) < bestScore)) continue;
                bestScore = score;
                best = candidate2;
            }
            return best;
        }

        @Override
        public void growCord(Block block) {
            int chosenTask;
            Tile next;
            boolean overSoftCap;
            ++this.retry;
            ++this.growRestart;
            int ownNeoplasmNeighbors = 0;
            boolean hasForwardChild = false;
            Tile backT = this.backTile();
            for (int a = 0; a < 4; ++a) {
                int dir = Mathf.mod((int)(this.facingRot + a), (int)4);
                Tile man = this.tile.nearby(dir);
                if (man == null || !(man.build instanceof NeoplasmBlock.NeoplasmBuilding) || man.build.team != this.team) continue;
                ++ownNeoplasmNeighbors;
                if (backT == null || backT == man) continue;
                this.retry = 0;
                hasForwardChild = true;
            }
            if (ownNeoplasmNeighbors >= 4) {
                super.growCord(block);
                return;
            }
            if (this.task < 0 || this.task > 2) {
                this.task = 2;
            }
            boolean branching = hasForwardChild;
            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(this.team);
            NeoplasmColonyManager.ColonyState colony = NeoplasmColonyManager.get(this.team);
            if (colony != null && !colony.autoExpand) {
                super.growCord(block);
                return;
            }
            int strain = NeoplasmColonyManager.getEffectiveStrain(this.team);
            int hearts = colony != null ? Math.max(1, colony.hearts) : 1;
            int softCordCap = 120 + hearts * (160 + NeoplasmSettings.difficulty * 60);
            boolean bl = overSoftCap = colony != null && colony.cords >= softCordCap;
            if (branching) {
                float branchChance;
                if (overSoftCap) {
                    super.growCord(block);
                    return;
                }
                float f = adrenal ? 0.045f : (branchChance = this.hopDist <= 14 ? 0.025f : 0.012f);
                if (strain == 1) {
                    branchChance *= 1.1f;
                } else if (strain == 2) {
                    branchChance *= 0.92f;
                }
                if (ownNeoplasmNeighbors >= 3 || !Mathf.chance((double)branchChance)) {
                    super.growCord(block);
                    return;
                }
            } else {
                float tipChance;
                if (this.hopDist <= 10 && (colony == null || colony.drills == 0)) {
                    tipChance = adrenal ? 0.8f : 0.68f;
                } else if (this.hopDist <= 14) {
                    tipChance = adrenal ? 0.72f : 0.48f;
                } else if (this.hopDist <= 28) {
                    tipChance = adrenal ? 0.48f : 0.26f;
                } else {
                    float f = tipChance = adrenal ? 0.3f : 0.14f;
                }
                if (strain == 1) {
                    tipChance = Math.min(0.85f, tipChance * 1.1f);
                } else if (strain == 2) {
                    tipChance *= 0.92f;
                }
                if (overSoftCap) {
                    tipChance *= 0.35f;
                }
                if (!Mathf.chance((double)tipChance)) {
                    super.growCord(block);
                    return;
                }
            }
            if ((next = this.pickSpreadTile(chosenTask = branching ? this.alternateTask(this.task) : this.task, branching)) != null) {
                int rot = this.tile.relativeTo(next);
                if (rot < 0) {
                    rot = NeoplasmBlock.outwardDirection(this.tile, next);
                }
                NeoplasmBlock.setTileSynced(next, RBlocks.cord, this.team);
                Building building = next.build;
                if (building instanceof CordBuild) {
                    CordBuild cordBuild = (CordBuild)building;
                    cordBuild.task = branching ? chosenTask : (Mathf.randomBoolean((float)0.92f) ? chosenTask : this.alternateTask(chosenTask));
                    cordBuild.facingRot = rot;
                    cordBuild.prev = this;
                    cordBuild.hopDist = this.hopDist + 1;
                }
                this.growRestart = 0;
            }
            super.growCord(block);
        }

        public Tile pathfind(int pathTarget) {
            if (RVars.pathfinderCustom == null || this.tile == null) {
                return null;
            }
            int costType = 3;
            Tile targetTile = RVars.pathfinderCustom.getTargetTileD4(this.tile, RVars.pathfinderCustom.getField(this.team, costType, pathTarget));
            if (targetTile != null && this.tile != targetTile) {
                return targetTile;
            }
            return null;
        }

        @Override
        public void update() {
            super.update();
            if (!this.isValid() || this.tile == null || this.tile.build != this) {
                return;
            }
            Building building = this.back();
            if (building instanceof NeoplasmBlock.NeoplasmBuilding) {
                NeoplasmBlock.NeoplasmBuilding neoplasmBuilding = (NeoplasmBlock.NeoplasmBuilding)building;
                if (neoplasmBuilding.team == this.team && neoplasmBuilding.reset) {
                    this.reset = true;
                }
            }
            if (this.Queue.size > 0) {
                this.coverQueue(this.pipe);
            }
            if (this.growRestart >= 2) {
                this.task = this.task == 2 ? 1 : (this.task == 1 ? 0 : 2);
                this.growRestart = 0;
            }
        }

        private boolean needsMatteAirlift(NeoplasmColonyManager.ColonyState colony) {
            if (colony == null || PathfinderExtended.SteamVents.isEmpty()) {
                return false;
            }
            if (this.team.data().countType(RUnitTypes.matte) >= Math.max(1, (colony.hearts + 1) / 2)) {
                return false;
            }
            boolean hasOpenDistantVent = false;
            for (int i = 0; i < PathfinderExtended.SteamVents.size; ++i) {
                Tile v = (Tile)PathfinderExtended.SteamVents.get(i);
                if (v == null || v.build != null || v.block() != Blocks.air || !(Mathf.dst2((float)this.x, (float)this.y, (float)v.worldx(), (float)v.worldy()) > 48400.0f)) continue;
                hasOpenDistantVent = true;
                break;
            }
            if (!hasOpenDistantVent && Units.closest((Team)this.team, (float)this.x, (float)this.y, u -> {
                SteamHugAI hug;
                UnitController patt19820$temp = u.controller();
                return patt19820$temp instanceof SteamHugAI && (hug = (SteamHugAI)patt19820$temp).isStucked();
            }) == null) {
                return false;
            }
            return Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)220.0f, b -> b.block == RBlocks.matteSpawner) == null;
        }

        /*
         * Enabled aggressive block sorting
         */
        @Override
        public void updateBeat() {
            block38: {
                boolean runRadar;
                int minSynapseHop;
                Item carried;
                float localThreat;
                int turretCap;
                boolean antiWater;
                boolean antiTurret;
                int strain;
                int hearts;
                int stage;
                NeoplasmColonyManager.ColonyState colony;
                boolean cordMode;
                block39: {
                    Block choice;
                    block42: {
                        boolean belowSpawnerCap;
                        int tier;
                        boolean siegeFocus;
                        boolean airFocus;
                        int adapt;
                        block40: {
                            float r;
                            boolean belowCrafterCap;
                            block48: {
                                block47: {
                                    block46: {
                                        block45: {
                                            block44: {
                                                block43: {
                                                    boolean needsFirstCrafter;
                                                    block41: {
                                                        boolean canBuildHere;
                                                        int spawnerCap;
                                                        if (this.tryPlaceDrillHere()) {
                                                            return;
                                                        }
                                                        float corrosionDmg = (NeoplasmColonyManager.isAdrenalActive(this.team) ? 7.0f : 4.0f) * NeoplasmSettings.difficultyCorrosionMult();
                                                        this.corrodeAdjacentEnemies(corrosionDmg);
                                                        cordMode = true;
                                                        if (!this.grow || this.reset) break block38;
                                                        colony = NeoplasmColonyManager.get(this.team);
                                                        stage = colony != null ? colony.stage : 1;
                                                        hearts = colony != null ? Math.max(1, colony.hearts) : 1;
                                                        strain = NeoplasmColonyManager.getEffectiveStrain(this.team);
                                                        adapt = NeoplasmColonyManager.getAdaptationMode(this.team);
                                                        airFocus = adapt == 1 || adapt == 5 || strain == 3;
                                                        siegeFocus = adapt == 2 || strain == 2;
                                                        antiTurret = adapt == 3;
                                                        boolean bl = antiWater = adapt == 4;
                                                        int n = stage <= 1 ? Math.min(4, 2 + hearts) : (spawnerCap = 3 + hearts * 3 + NeoplasmSettings.difficulty * 2 + (strain == 1 ? 1 : 0));
                                                        int crafterCap = stage <= 1 ? 1 : 1 + hearts + (strain == 3 ? 1 : 0);
                                                        turretCap = stage <= 1 ? 2 : 2 + hearts * 3 + NeoplasmSettings.difficulty * 2;
                                                        localThreat = NeoplasmColonyManager.getGroundThreat(this.team, this.tile);
                                                        carried = this.current != null ? this.current : this.items.first();
                                                        tier = NeoplasmBlock.itemTier(carried);
                                                        if (carried == null || tier < 0 || this.adjacentToHeart()) break block39;
                                                        boolean needsFirstSpawner = colony != null && colony.spawners == 0;
                                                        needsFirstCrafter = colony != null && colony.crafters == 0 && colony.spawners >= 1;
                                                        belowSpawnerCap = colony == null || colony.spawners < spawnerCap;
                                                        belowCrafterCap = colony == null || colony.crafters < crafterCap;
                                                        float checkRange = needsFirstSpawner ? 36.0f : 88.0f;
                                                        boolean bl2 = canBuildHere = tier == 0 && needsFirstCrafter && belowCrafterCap || belowSpawnerCap && !this.hasNearbyConsumer(carried, checkRange);
                                                        if (!canBuildHere) break block39;
                                                        choice = null;
                                                        if (tier != 0) break block40;
                                                        if (!needsFirstSpawner) break block41;
                                                        choice = Mathf.chance((double)0.6f) ? RBlocks.wormSpawner : RBlocks.renaleSpawner;
                                                        break block42;
                                                    }
                                                    if (!needsFirstCrafter || !belowCrafterCap) break block43;
                                                    choice = RBlocks.oxideCrafter;
                                                    break block42;
                                                }
                                                boolean canGrowLeech = belowSpawnerCap && stage >= 2 && colony != null && colony.crafters > 0 && Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)160.0f, b -> b.block == RBlocks.leechSpawner) == null;
                                                r = Mathf.random();
                                                if (!canGrowLeech) break block44;
                                                float f = airFocus || antiWater ? 0.3f : 0.18f;
                                                if (!(r < f)) break block44;
                                                choice = RBlocks.leechSpawner;
                                                break block42;
                                            }
                                            if (!belowCrafterCap || !airFocus && !antiTurret || stage < 2 || !(r < 0.42f)) break block45;
                                            choice = RBlocks.oxideCrafter;
                                            break block42;
                                        }
                                        if (!belowSpawnerCap || strain != 1 || !(r < 0.65f)) break block46;
                                        choice = Mathf.chance((double)0.55f) ? RBlocks.wormSpawner : RBlocks.walkySpawner;
                                        break block42;
                                    }
                                    if (!belowSpawnerCap || !(r < 0.44f)) break block47;
                                    choice = RBlocks.wormSpawner;
                                    break block42;
                                }
                                if (!belowSpawnerCap || !(r < 0.68f)) break block48;
                                choice = RBlocks.renaleSpawner;
                                break block42;
                            }
                            if (belowSpawnerCap && r < 0.88f) {
                                choice = RBlocks.walkySpawner;
                                break block42;
                            } else if (belowCrafterCap) {
                                choice = RBlocks.oxideCrafter;
                            }
                            break block42;
                        }
                        if (tier == 1 && stage >= 2 && belowSpawnerCap) {
                            boolean hasOxide;
                            boolean bl = hasOxide = stage >= 3 && colony != null && colony.crafters > 0;
                            choice = stage >= 3 && this.needsMatteAirlift(colony) && Mathf.chance((double)0.35f) ? RBlocks.matteSpawner : (adapt == 5 ? (hasOxide && Mathf.chance((double)0.55f) ? RBlocks.kalyxSpawner : RBlocks.squidSpawner) : (antiWater && hasOxide ? (Mathf.chance((double)0.68f) ? RBlocks.lancerSpawner : RBlocks.kalyxSpawner) : (antiTurret ? (hasOxide && Mathf.chance((double)0.45f) ? RBlocks.lancerSpawner : RBlocks.muleSpawner) : (airFocus && !siegeFocus ? (hasOxide && Mathf.chance((double)0.48f) ? (Mathf.chance((double)0.75) ? RBlocks.kalyxSpawner : RBlocks.lancerSpawner) : (Mathf.chance((double)0.78f) ? RBlocks.squidSpawner : RBlocks.muleSpawner)) : (siegeFocus ? (hasOxide && Mathf.chance((double)0.42f) ? RBlocks.lancerSpawner : (Mathf.chance((double)0.82f) ? RBlocks.muleSpawner : RBlocks.squidSpawner)) : (hasOxide && Mathf.chance((double)0.44f) ? (Mathf.chance((double)0.5) ? RBlocks.lancerSpawner : RBlocks.kalyxSpawner) : (Mathf.chance((double)0.5) ? RBlocks.muleSpawner : RBlocks.squidSpawner)))))));
                        } else if (tier == 2 && stage >= 3 && belowSpawnerCap) {
                            boolean wantLeech;
                            float r = Mathf.random();
                            boolean bl = wantLeech = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)160.0f, b -> b.block == RBlocks.leechSpawner) == null;
                            choice = antiTurret ? (r < 0.65f ? RBlocks.hydroBomberSpawner : (r < 0.88f ? RBlocks.lancerSpawner : RBlocks.kalyxSpawner)) : (antiWater ? (r < 0.55f ? RBlocks.lancerSpawner : (wantLeech && r < 0.78f ? RBlocks.leechSpawner : RBlocks.kalyxSpawner)) : (adapt == 5 || airFocus && !siegeFocus ? (wantLeech && r < 0.28f ? RBlocks.leechSpawner : (r < 0.7f ? RBlocks.kalyxSpawner : RBlocks.hydroBomberSpawner)) : (siegeFocus ? (r < 0.48f ? RBlocks.lancerSpawner : (r < 0.85f ? RBlocks.hydroBomberSpawner : RBlocks.kalyxSpawner)) : (wantLeech && r < 0.2f ? RBlocks.leechSpawner : (r < 0.44f ? RBlocks.lancerSpawner : (r < 0.7f ? RBlocks.kalyxSpawner : RBlocks.hydroBomberSpawner))))));
                        } else if (tier == 3 && stage >= 3) {
                            boolean nearbyApex;
                            boolean bl = nearbyApex = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)200.0f, b -> b.block == RBlocks.palliumSpawner || b.block == RBlocks.behemothSpawner) != null;
                            if (!nearbyApex) {
                                if (adapt == 5 || airFocus && !siegeFocus) {
                                    choice = Mathf.chance((double)0.82f) ? RBlocks.palliumSpawner : RBlocks.behemothSpawner;
                                } else if (siegeFocus || antiTurret) {
                                    choice = Mathf.chance((double)0.82f) ? RBlocks.behemothSpawner : RBlocks.palliumSpawner;
                                } else {
                                    int palliums = this.team.data().countType(RUnitTypes.pallium);
                                    int behemoths = this.team.data().countType(RUnitTypes.behemoth);
                                    if (behemoths < palliums) {
                                        choice = RBlocks.behemothSpawner;
                                    } else if (palliums < behemoths) {
                                        choice = RBlocks.palliumSpawner;
                                    } else {
                                        Block block = choice = Mathf.chance((double)0.5) ? RBlocks.behemothSpawner : RBlocks.palliumSpawner;
                                    }
                                }
                            }
                        }
                    }
                    if (choice != null && this.ReplaceToNear(choice)) {
                        this.current = null;
                        this.lastItemSource = null;
                        this.items.clear();
                        super.updateBeat();
                        return;
                    }
                }
                int synapseCap = 1 + hearts + (antiWater || strain == 1 ? 1 : 0);
                int n = minSynapseHop = antiWater ? 10 : 16;
                if (stage >= 2 && this.hopDist >= minSynapseHop && carried == null && !this.adjacentToHeart() && (colony == null || colony.synapses < synapseCap) && Mathf.chance((double)(antiWater ? (double)0.14f : (double)0.08f))) {
                    boolean nearbySynapseOrHeart;
                    boolean bl = nearbySynapseOrHeart = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)(antiWater ? 175.0f : 220.0f), b -> b.block == RBlocks.synapseNode || b.block == RBlocks.heart && b.within(this.x, this.y, 140.0f)) != null;
                    if (!nearbySynapseOrHeart && this.ReplaceToNear(RBlocks.synapseNode)) {
                        super.updateBeat();
                        return;
                    }
                }
                if (this.radarTick < 0) {
                    this.radarTick = this.tile != null ? this.tile.pos() & 3 : 0;
                }
                ++this.radarTick;
                boolean bl = runRadar = localThreat >= 1.2f || this.radarTick % 3 == 0 && this.countAdjacentOwnCords(this.tile) < 3;
                if (runRadar) {
                    boolean hasEconomy;
                    int carapaceCap = Math.max(2, 3 + hearts * 4 + (strain == 2 || antiTurret ? 2 : 0) - (strain == 1 ? 2 : 0));
                    if (!(stage < 2 || carried != null || this.adjacentToHeart() || colony != null && colony.carapaces >= carapaceCap || this.left() != null && this.right() != null || this.countAdjacentOwnCords(this.tile) > 2)) {
                        float f = antiTurret ? 1.2f : 1.6f;
                        if (localThreat >= f || Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)120.0f, u -> u.type.killable && u.type.hittable) != null || Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)120.0f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null) {
                            boolean tooClose;
                            boolean bl3 = tooClose = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)56.0f, b -> b.block == RBlocks.carapaceWall) != null;
                            if (!tooClose && this.ReplaceTo(RBlocks.carapaceWall)) {
                                super.updateBeat();
                                return;
                            }
                        }
                    }
                    if (stage >= 2 && (Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)180.0f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null || localThreat >= 2.8f)) {
                        boolean tooClose;
                        boolean bl4 = tooClose = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)88.0f, b -> b.block == RBlocks.neoplasiaBomb) != null;
                        if (!tooClose && this.left() == null && this.right() == null && this.ReplaceTo(RBlocks.neoplasiaBomb)) {
                            super.updateBeat();
                            return;
                        }
                    }
                    boolean belowTurretCap = colony == null || colony.turrets < turretCap;
                    boolean bl5 = hasEconomy = colony != null && (colony.spawners >= 1 || colony.turrets < 2);
                    if (belowTurretCap && stage >= 3 && hasEconomy && (Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)380.0f, u -> u.type.killable && u.type.hittable) != null || Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)360.0f, b -> b.isValid() && (b instanceof Turret.TurretBuild || b.block.flags.contains((Enum)BlockFlag.core))) != null)) {
                        boolean tooClose;
                        boolean bl6 = tooClose = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)300.0f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.pore) != null;
                        if (!tooClose && this.ReplaceTo(RBlocks.pore)) {
                            super.updateBeat();
                            return;
                        }
                    }
                    if (belowTurretCap && stage >= 2 && hasEconomy && (Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)(antiTurret || antiWater ? 275.0f : 265.0f), b -> b.isValid() && b instanceof Turret.TurretBuild) != null || Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)255.0f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null || Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)240.0f, Building::isValid) != null)) {
                        boolean tooClose;
                        boolean bl7 = tooClose = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)(antiTurret || antiWater ? 175.0f : 200.0f), b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.mortarSac) != null;
                        if (!tooClose && this.ReplaceTo(RBlocks.mortarSac)) {
                            super.updateBeat();
                            return;
                        }
                    }
                    if (belowTurretCap && stage >= 2 && (Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)150.0f, u -> u.type.killable && u.type.hittable) != null || Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)150.0f, Building::isValid) != null || localThreat >= 3.5f)) {
                        boolean tooClose;
                        boolean bl8 = tooClose = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)170.0f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.bloom) != null;
                        if (!tooClose && this.ReplaceTo(RBlocks.bloom)) {
                            super.updateBeat();
                            return;
                        }
                    }
                    if (belowTurretCap && (Units.closestEnemy((Team)this.team, (float)this.x, (float)this.y, (float)85.0f, u -> u.type.killable && u.type.hittable) != null || Units.findEnemyTile((Team)this.team, (float)this.x, (float)this.y, (float)85.0f, Building::isValid) != null || localThreat >= 2.2f)) {
                        boolean tooClose;
                        boolean bl9 = tooClose = Units.closestBuilding((Team)this.team, (float)this.x, (float)this.y, (float)100.0f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.tole) != null;
                        if (!tooClose && this.ReplaceTo(RBlocks.tole)) {
                            super.updateBeat();
                            return;
                        }
                    }
                }
                if (cordMode) {
                    this.growCord(RBlocks.cord);
                }
            }
            if (this.reset) {
                this.grow = false;
                this.alreadyBeat = false;
                this.ready = false;
                this.beatTimer = 0.0f;
                this.reset = false;
            }
            super.updateBeat();
        }

        @Override
        public void updateAfterBeat() {
            Item item;
            Item item2 = item = this.current != null ? this.current : this.items.first();
            if (item == null) {
                this.current = null;
                return;
            }
            int tier = NeoplasmBlock.itemTier(item);
            Seq consumers = new Seq(4);
            Building bestDemandCord = null;
            byte bestDemandDist = 120;
            Seq openCords = new Seq(4);
            NeoplasmBlock.NeoplasmBuilding fallback = null;
            CordBuild swapCandidate = null;
            for (int i = 0; i < 4; ++i) {
                boolean helpsOther;
                NeoplasmBlock.NeoplasmBuilding dest = this.getNeoplasm(this.nearby(Mathf.mod((int)(this.facingRot + i), (int)4)));
                if (dest == null || dest.team != this.team) continue;
                if (this.validBuilding(dest, item)) {
                    byte dDist;
                    if (!(dest instanceof CordBuild)) {
                        consumers.add((Object)dest);
                        continue;
                    }
                    byte by = dDist = tier >= 0 ? dest.demandDist[tier] : (byte)120;
                    if (dDist < bestDemandDist && (dest != this.lastItemSource || dDist < this.demandDist[tier])) {
                        bestDemandDist = dDist;
                        bestDemandCord = dest;
                    }
                    if (dest != this.lastItemSource) {
                        openCords.add((Object)dest);
                        continue;
                    }
                    fallback = dest;
                    continue;
                }
                if (!(dest instanceof CordBuild)) continue;
                CordBuild otherCord = (CordBuild)dest;
                if (otherCord.current == null || otherCord.current == item) continue;
                int otherTier = NeoplasmBlock.itemTier(otherCord.current);
                boolean helpsThis = tier >= 0 && otherCord.demandDist[tier] < this.demandDist[tier];
                boolean bl = helpsOther = otherTier >= 0 && this.demandDist[otherTier] < otherCord.demandDist[otherTier];
                if (!helpsThis && !helpsOther && (tier < 0 || (otherCord.downstreamDemand & 1 << tier) == 0) && (otherTier < 0 || (this.downstreamDemand & 1 << otherTier) == 0)) continue;
                swapCandidate = otherCord;
            }
            Building dest = null;
            if (consumers.size > 0) {
                dest = (Building)consumers.get(Mathf.random((int)0, (int)(consumers.size - 1)));
            } else if (bestDemandCord != null && bestDemandDist < 120) {
                dest = bestDemandCord;
            } else if (openCords.size > 0) {
                dest = (Building)openCords.get(Mathf.random((int)0, (int)(openCords.size - 1)));
            } else {
                if (swapCandidate != null) {
                    Item otherItem = swapCandidate.current;
                    this.items.clear();
                    swapCandidate.items.clear();
                    this.current = otherItem;
                    this.items.add(otherItem, 1);
                    this.lastItemSource = swapCandidate;
                    swapCandidate.current = item;
                    swapCandidate.items.add(item, 1);
                    swapCandidate.lastItemSource = this;
                    return;
                }
                if (fallback != null) {
                    dest = fallback;
                }
            }
            if (dest != null && this.validBuilding(dest, item)) {
                this.current = null;
                this.lastItemSource = null;
                this.items.clear();
                dest.handleItem((Building)this, item);
            }
        }

        public void coverQueue(Block cordPlacement) {
            for (int i = this.Queue.size - 1; i >= 0; --i) {
                Tile target = (Tile)this.Queue.get(i);
                if (target == null) {
                    this.Queue.remove(i);
                    continue;
                }
                if (target.build == null && !this.CantReplace(target.block()) && this.passable(target, true) && !NeoplasmColonyManager.isCauterized(target) && !NeoplasmBlock.wouldForm2x2Cord(target)) {
                    NeoplasmBlock.setTileSynced(target, cordPlacement, this.team, 0);
                    this.Queue.remove(i);
                    continue;
                }
                if (!(target.build instanceof CordBuild)) continue;
                this.Queue.remove(i);
            }
        }

        @Override
        public void death() {
            if (this.current != null) {
                this.current = null;
                this.lastItemSource = null;
                this.items.clear();
            }
            super.death();
        }

        public Building back() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4((int)(this.facingRot + 2)).x * trns, Geometry.d4((int)(this.facingRot + 2)).y * trns);
        }

        public Tile backTile() {
            int trns = this.block.size / 2 + 1;
            return this.nearbyXY(Geometry.d4((int)(this.facingRot + 2)).x * trns, Geometry.d4((int)(this.facingRot + 2)).y * trns);
        }

        public Building right() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4((int)(this.facingRot + 3)).x * trns, Geometry.d4((int)(this.facingRot + 3)).y * trns);
        }

        public Building left() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4((int)(this.facingRot + 1)).x * trns, Geometry.d4((int)(this.facingRot + 1)).y * trns);
        }

        public Building front() {
            int trns = this.block.size / 2 + 1;
            return this.nearby(Geometry.d4((int)this.facingRot).x * trns, Geometry.d4((int)this.facingRot).y * trns);
        }

        @Override
        public void takeBlood() {
            NeoplasmBlock.NeoplasmBuilding right;
            NeoplasmBlock.NeoplasmBuilding left;
            if (this.liquids.get(this.blood) >= CausticCord.this.liquidCapacity - 0.5f) {
                return;
            }
            NeoplasmBlock.NeoplasmBuilding behind = this.getNeoplasm(this.back());
            if (behind != null && this.liquids.get(this.blood) < CausticCord.this.liquidCapacity - 0.5f) {
                this.moveFromLiquid(behind, this.blood);
            }
            if ((left = this.getNeoplasm(this.left())) != null && this.liquids.get(this.blood) < CausticCord.this.liquidCapacity - 0.5f) {
                this.moveFromLiquid(left, this.blood);
            }
            if ((right = this.getNeoplasm(this.right())) != null && this.liquids.get(this.blood) < CausticCord.this.liquidCapacity - 0.5f) {
                this.moveFromLiquid(right, this.blood);
            }
        }

        protected void drawAt(float x, float y, int bits, float rotation, Autotiler.SliceMode slice) {
            Draw.z((float)29.5f);
            int safeBits = Mathf.clamp((int)bits, (int)0, (int)(CausticCord.this.tiles.length - 1));
            TextureRegion baseRegion = CausticCord.this.tiles[safeBits];
            if (baseRegion == null || !baseRegion.found()) {
                baseRegion = CausticCord.this.tiles[0] != null ? CausticCord.this.tiles[0] : CausticCord.this.region;
            }
            TextureRegion textureRegion = CausticCord.this.sliced(baseRegion, slice);
            Color pulse = this.activeBeatColor();
            float starveTint = this.previousBeat > 220.0f ? Mathf.clamp((float)((this.previousBeat - 220.0f) / 360.0f)) : 0.0f;
            Tmp.c1.set(Color.white).lerp(pulse, Mathf.clamp((float)(this.beat - 1.0f)));
            if (this.elementalSlowTimer > 0.0f) {
                Tmp.c1.lerp(Liquids.water.color, 0.35f);
            }
            if (starveTint > 0.0f) {
                Tmp.c1.lerp(Color.darkGray, starveTint * 0.62f);
            }
            float color = Tmp.c1.toFloatBits();
            float xs = this.xscl > 0 ? (float)this.xscl + (this.beat - 1.0f) : (float)this.xscl - (this.beat - 1.0f);
            float ys = this.yscl > 0 ? (float)this.yscl + (this.beat - 1.0f) : (float)this.yscl - (this.beat - 1.0f);
            float w = (float)textureRegion.width * textureRegion.scl() * xs;
            float h = (float)textureRegion.height * textureRegion.scl() * -ys;
            float u = textureRegion.u;
            float u2 = textureRegion.u2;
            float v = textureRegion.v;
            float v2 = textureRegion.v2;
            float x0 = x - w / 2.0f;
            float y0 = y - h / 2.0f;
            boolean flipY = this.facingRot != 1;
            boolean flipX = this.facingRot != 3;
            Building bFront = this.front();
            Building bBack = this.back();
            Building bLeft = this.left();
            Building bRight = this.right();
            float stretchFactor = 6.0f;
            boolean hasFront = bFront instanceof NeoplasmBlock.NeoplasmBuilding;
            boolean hasBack = bBack instanceof NeoplasmBlock.NeoplasmBuilding;
            boolean hasLeft = bLeft instanceof NeoplasmBlock.NeoplasmBuilding;
            boolean hasRight = bRight instanceof NeoplasmBlock.NeoplasmBuilding;
            float stretchFront = hasFront ? (((NeoplasmBlock.NeoplasmBuilding)bFront).beat - 1.0f) * stretchFactor : 0.0f;
            float stretchBack = hasBack ? (((NeoplasmBlock.NeoplasmBuilding)bBack).beat - 1.0f) * stretchFactor : 0.0f;
            float stretchLeft = hasLeft ? (((NeoplasmBlock.NeoplasmBuilding)bLeft).beat - 1.0f) * stretchFactor : 0.0f;
            float stretchRight = hasRight ? (((NeoplasmBlock.NeoplasmBuilding)bRight).beat - 1.0f) * stretchFactor : 0.0f;
            float[] vertices = this.quadVertices;
            vertices[0] = x0 - (hasLeft && !flipX ? stretchLeft : (hasRight && flipX ? stretchRight : 0.0f));
            vertices[1] = y0 + (hasBack && !flipY ? stretchBack : (hasFront && flipY ? stretchFront : 0.0f));
            vertices[2] = color;
            vertices[3] = u;
            vertices[4] = v;
            vertices[5] = 0.0f;
            vertices[6] = x0 + w + (hasLeft && !flipX ? stretchLeft : (hasRight && flipX ? stretchRight : 0.0f));
            vertices[7] = y0 + (hasFront && !flipY ? stretchFront : (hasBack && flipY ? stretchBack : 0.0f));
            vertices[8] = color;
            vertices[9] = u2;
            vertices[10] = v;
            vertices[11] = 0.0f;
            vertices[12] = x0 + w + (hasRight && !flipX ? stretchRight : (hasLeft && flipX ? stretchLeft : 0.0f));
            vertices[13] = y0 + h - (hasFront && !flipY ? stretchFront : (hasBack && flipY ? stretchBack : 0.0f));
            vertices[14] = color;
            vertices[15] = u2;
            vertices[16] = v2;
            vertices[17] = 0.0f;
            vertices[18] = x0 - (hasRight && !flipX ? stretchRight : (hasLeft && flipX ? stretchLeft : 0.0f));
            vertices[19] = y0 + h - (hasBack && !flipY ? stretchBack : (hasFront && flipY ? stretchFront : 0.0f));
            vertices[20] = color;
            vertices[21] = u;
            vertices[22] = v2;
            vertices[23] = 0.0f;
            Draw.vert((Texture)textureRegion.texture, (float[])vertices, (int)0, (int)vertices.length);
            Draw.color();
            Draw.scl();
        }

        public void onProximityUpdate() {
            super.onProximityUpdate();
            int bit = 0;
            for (int i = 0; i < 8; ++i) {
                Building building;
                Tile neighborTile = Vars.world.tile(this.tile.x + Geometry.d8((int)i).x, this.tile.y + Geometry.d8((int)i).y);
                if (neighborTile == null || !((building = neighborTile.build) instanceof NeoplasmBlock.NeoplasmBuilding)) continue;
                NeoplasmBlock.NeoplasmBuilding neoplasmBuilding = (NeoplasmBlock.NeoplasmBuilding)building;
                if (neoplasmBuilding.team != this.team) continue;
                bit |= 1 << i;
            }
            this.blendbits = this.bitmask[bit];
            this.xscl = 1;
            this.yscl = 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(this.facingRot);
            write.i(this.task);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            this.facingRot = read.i();
            this.task = read.i();
        }
    }
}

