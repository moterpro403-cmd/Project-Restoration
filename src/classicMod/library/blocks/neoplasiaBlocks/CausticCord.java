package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import arc.math.geom.*;
import arc.struct.Seq;
import arc.util.*;
import arc.util.io.*;
import classicMod.content.*;
import classicMod.library.ai.*;
import mindustry.Vars;
import mindustry.entities.Units;
import mindustry.gen.Building;
import mindustry.graphics.Layer;
import mindustry.type.Item;
import mindustry.world.*;
import mindustry.world.blocks.Autotiler;
import mindustry.world.blocks.defense.turrets.Turret;
import mindustry.world.meta.BlockFlag;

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
        private int radarTick = -1;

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
                int tier = itemTier(current);
                float pulse = Mathf.clamp(beat - 1f);
                Color veinCol = tier == TIER_APEX ? Color.valueOf("8ead44")
                        : (tier == TIER_OXIDE ? Color.valueOf("c370c9")
                        : (tier == TIER_HEAVY ? Color.valueOf("736d66") : Color.valueOf("cd6240")));

                // Living directional nutrient stream trailing from upstream source into this cord!
                if (lastItemSource != null && lastItemSource.isValid() && within(lastItemSource, 12f)) {
                    float flowT = (Time.time * 0.08f + (tile != null ? (tile.pos() & 7) * 0.125f : 0f)) % 1f;
                    float fx = Mathf.lerp(lastItemSource.x, x, flowT);
                    float fy = Mathf.lerp(lastItemSource.y, y, flowT);
                    Draw.color(veinCol, 0.36f + pulse * 0.30f);
                    Fill.circle(fx, fy, 1.35f + pulse * 0.55f);
                }

                Draw.color(veinCol, (tier >= TIER_OXIDE ? 0.34f : 0.22f) + pulse * 0.34f);
                Fill.circle(x, y, itemSize * (tier >= TIER_OXIDE ? 0.58f : 0.44f) * (1f + pulse * 0.35f));

                Draw.color();
                float itemScl = itemSize * (1f + pulse * 0.45f);
                Draw.rect(current.fullIcon, x, y, itemScl, itemScl);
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

        private boolean canGrowInto(Tile target, boolean allowHealMerge) {
            if (target == null || target == this.tile) return false;
            if (!passable(target, true) || CantReplace(target.block())) return false;
            if (NeoplasmColonyManager.isCauterized(target)) return false;
            if (wouldForm2x2Cord(target)) return false;

            int adjCords = countAdjacentOwnCords(target);
            if (allowHealMerge || hasDrillableOreAtOrAdjacent(target)) {
                return adjCords <= 2;
            }
            return adjCords <= 1;
        }

        private boolean adjacentToHeart() {
            for (int i = 0; i < proximity.size; i++) {
                if (proximity.get(i) instanceof CausticHeart.HeartBuilding) return true;
            }
            return false;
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
            return Mathf.randomBoolean() ? PathfinderCustom.fieldOres : PathfinderCustom.fieldVent;
        }

        private int flowCost(PathfinderCustom.Flowfield field, Tile target) {
            if (field == null || target == null) return Integer.MAX_VALUE;
            int w = field.weightAt(target);
            return w < 0 ? Integer.MAX_VALUE : w;
        }

        @Nullable
        private Tile pickSpreadTile(int currentTask, boolean branching) {
            boolean avoid = NeoplasmSettings.globalDeathAvoidance;
            // 1. Self-healing priority: stitch back severed arteries once nearby threat subsides!
            for (int d = 0; d < 4; d++) {
                Tile candidate = this.tile.nearby(d);
                if (candidate != null
                        && NeoplasmColonyManager.isHealHint(team, candidate)
                        && (!avoid || NeoplasmColonyManager.getGroundThreat(team, candidate) < 2.2f)
                        && canGrowInto(candidate, true)) {
                    NeoplasmColonyManager.clearHealHint(team, candidate);
                    RFx.arteryHeal.at(candidate.worldx(), candidate.worldy());
                    return candidate;
                }
            }

            // 1b. Immediate ore-magnet snap: if an adjacent passable tile sits on floor ore or touches wall ore
            // (and has no nearby CausticDrill yet), step straight onto it immediately!
            for (int d = 0; d < 4; d++) {
                Tile candidate = this.tile.nearby(d);
                if (candidate != null && canGrowInto(candidate, false)
                        && hasDrillableOreAtOrAdjacent(candidate)
                        && Units.closestBuilding(team, candidate.worldx(), candidate.worldy(), 16f,
                        b -> b.block == RBlocks.neoplasiaDrill) == null) {
                    return candidate;
                }
            }

            PathfinderCustom.Flowfield field = pathfinderCustom != null
                    ? pathfinderCustom.getField(team, PathfinderCustom.costNeoplasm, currentTask)
                    : null;

            // 2. Follow flowfield directly (do NOT reject tiles beside walls so cords reach wall ores & corridors!).
            if (!branching) {
                Tile preferred = pathfind(currentTask);
                if (canGrowInto(preferred, false)
                        && (!avoid || NeoplasmColonyManager.getGroundThreat(team, preferred) < 2.5f)) {
                    return preferred;
                }
            }

            // 3. Threat-aware, density-spaced multi-directional scoring so tendrils flank and fan out!
            Tile best = null;
            float bestScore = Float.MAX_VALUE;
            int selfCost = flowCost(field, this.tile);
            int startDir = Mathf.random(0, 3);

            for (int i = 0; i < 4; i++) {
                int dir = (startDir + i) & 3;
                Tile candidate = this.tile.nearby(dir);
                if (!canGrowInto(candidate, false)) continue;

                int localDensity = countNearbyOwnCords(candidate, 2);
                if (branching && localDensity > 4 && !hasDrillableOreAtOrAdjacent(candidate)) continue;

                float threat = avoid ? NeoplasmColonyManager.getGroundThreat(team, candidate) : 0f;
                int cCost = flowCost(field, candidate);

                float score = 0f;
                if (cCost != Integer.MAX_VALUE && selfCost != Integer.MAX_VALUE) {
                    score += (cCost - selfCost) * 2.4f;
                } else if (cCost == Integer.MAX_VALUE) {
                    score += 8f;
                }

                if (hasDrillableOreAtOrAdjacent(candidate)
                        && Units.closestBuilding(team, candidate.worldx(), candidate.worldy(), 16f,
                        b -> b.block == RBlocks.neoplasiaDrill) == null) {
                    score -= 25f;
                }

                score += threat * 5.5f;
                score += localDensity * 4.5f;
                if (!branching && dir == facingRot) score -= 1.2f;
                if (branching && dir != facingRot && dir != Mathf.mod(facingRot + 2, 4)) score -= 2.2f;
                score += Mathf.random(0f, 1.4f);

                if (score < bestScore) {
                    bestScore = score;
                    best = candidate;
                }
            }

            return best;
        }

        @Override
        public void damage(float amount) {
            if (amount > 0f && NeoplasmColonyManager.hasMutation(team, 1, NeoplasmColonyManager.MUT_VASCULAR)) {
                amount *= 1.15f; // Vascular Overdrive trade-off: softer cords take +15% damage
            }
            super.damage(amount);
        }

        @Override
        public void growCord(Block block) {
            retry++;
            growRestart++;

            int ownNeoplasmNeighbors = 0;
            boolean hasForwardChild = false;
            Tile backT = backTile();
            for (int a = 0; a < 4; a++) {
                int dir = Mathf.mod(facingRot + a, 4);
                Tile man = this.tile.nearby(dir);
                if (man != null && man.build instanceof NeoplasmBuilding && man.build.team == team) {
                    ownNeoplasmNeighbors++;
                    if (backT != null && backT != man) {
                        retry = 0;
                        hasForwardChild = true;
                    }
                }
            }

            if (ownNeoplasmNeighbors >= 4) {
                super.growCord(block);
                return;
            }

            if (task < PathfinderCustom.fieldCore || task > PathfinderCustom.fieldOres) {
                task = PathfinderCustom.fieldOres;
            }

            boolean branching = hasForwardChild;
            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(team);
            var colony = NeoplasmColonyManager.get(team);
            if ((colony != null && !colony.autoExpand) || NeoplasmColonyManager.isVascularShocked(team)) {
                super.growCord(block);
                return;
            }
            int strain = NeoplasmColonyManager.getEffectiveStrain(team);
            boolean hydrophobic = NeoplasmColonyManager.hasMutation(team, 1, NeoplasmColonyManager.MUT_HYDROPHOBIC);
            int hearts = colony != null ? Math.max(1, colony.hearts) : 1;
            int softCordCap = 120 + hearts * (160 + NeoplasmSettings.difficulty * 60);
            boolean overSoftCap = colony != null && colony.cords >= softCordCap;

            if (branching) {
                if (overSoftCap) {
                    super.growCord(block);
                    return;
                }
                float branchChance = adrenal ? 0.045f : (hopDist <= 14 ? 0.025f : 0.012f);
                if (strain == NeoplasmColonyManager.STRAIN_SWARM) branchChance *= 1.10f;
                else if (strain == NeoplasmColonyManager.STRAIN_CHITIN) branchChance *= 0.92f;
                if (hydrophobic) branchChance *= 0.88f; // Hydrophobic Bark trade-off: -12% cord spread
                if (ownNeoplasmNeighbors >= 3 || !Mathf.chance(branchChance)) {
                    super.growCord(block);
                    return;
                }
            } else {
                // Vascular pressure decays smoothly with distance from the nearest Cardius Heart:
                // reliable initial ore hookup (<=10 tiles), measured strategic creep across the map!
                float tipChance;
                if (hopDist <= 10 && (colony == null || colony.drills == 0)) {
                    tipChance = adrenal ? 0.80f : 0.68f;
                } else if (hopDist <= 14) {
                    tipChance = adrenal ? 0.72f : 0.48f;
                } else if (hopDist <= 28) {
                    tipChance = adrenal ? 0.48f : 0.26f;
                } else {
                    tipChance = adrenal ? 0.30f : 0.14f;
                }
                // Symmetrical balanced strain spread nudges (+10% Swarm / -8% Chitin)
                if (strain == NeoplasmColonyManager.STRAIN_SWARM) tipChance = Math.min(0.85f, tipChance * 1.10f);
                else if (strain == NeoplasmColonyManager.STRAIN_CHITIN) tipChance *= 0.92f;
                if (hydrophobic) tipChance *= 0.88f;
                if (overSoftCap) tipChance *= 0.35f;
                if (!Mathf.chance(tipChance)) {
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
                    cordBuild.hopDist = this.hopDist + 1;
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
                if (neoplasmBuilding.reset) reset = true;
            }
            if (Queue.size > 0) coverQueue(pipe);

            if (growRestart >= 2) {
                if (task == PathfinderCustom.fieldOres) {
                    task = PathfinderCustom.fieldVent;
                } else if (task == PathfinderCustom.fieldVent) {
                    task = PathfinderCustom.fieldCore;
                } else {
                    task = PathfinderCustom.fieldOres;
                }
                growRestart = 0;
            }
            // Note: tryPlaceDrillHere() runs on !grown creation and on every heartbeat (updateBeat),
            // avoiding per-frame spatial queries across thousands of cords on mobile!
        }

        private boolean needsMatteAirlift(NeoplasmColonyManager.ColonyState colony) {
            if (colony == null || PathfinderExtended.SteamVents.isEmpty()) return false;
            if (team.data().countType(RUnitTypes.matte) >= Math.max(1, (colony.hearts + 1) / 2)) return false;
            boolean hasOpenDistantVent = false;
            for (int i = 0; i < PathfinderExtended.SteamVents.size; i++) {
                Tile v = PathfinderExtended.SteamVents.get(i);
                if (v != null && v.build == null && v.block() == mindustry.content.Blocks.air) {
                    if (Mathf.dst2(x, y, v.worldx(), v.worldy()) > 220f * 220f) {
                        hasOpenDistantVent = true;
                        break;
                    }
                }
            }
            if (!hasOpenDistantVent) {
                // Also grow an ore-fed Matte carrier if any Vesicle is stranded by cliffs/liquid.
                if (Units.closest(team, x, y, u -> u.controller() instanceof SteamHugAI hug && hug.isStucked()) == null) {
                    return false;
                }
            }
            return Units.closestBuilding(team, x, y, 220f, b -> b.block == RBlocks.matteSpawner) == null;
        }

        @Override
        public void updateBeat() {
            if (tryPlaceDrillHere()) {
                return;
            }
            float corrosionDmg = (NeoplasmColonyManager.isAdrenalActive(team) ? 7f : 4f)
                    * NeoplasmSettings.difficultyCorrosionMult();
            corrodeAdjacentEnemies(corrosionDmg);

            boolean cordMode = true;
            if (grow && !reset) {
                var colony = NeoplasmColonyManager.get(team);
                int stage = colony != null ? colony.stage : 1;
                int hearts = colony != null ? Math.max(1, colony.hearts) : 1;
                int strain = NeoplasmColonyManager.getEffectiveStrain(team);
                int adapt = NeoplasmColonyManager.getAdaptationMode(team);
                boolean airFocus = adapt == NeoplasmColonyManager.ADAPT_AIR
                        || adapt == NeoplasmColonyManager.ADAPT_ANTI_FIRE
                        || strain == NeoplasmColonyManager.STRAIN_PLAGUE;
                boolean siegeFocus = adapt == NeoplasmColonyManager.ADAPT_SIEGE
                        || strain == NeoplasmColonyManager.STRAIN_CHITIN;
                boolean antiTurret = adapt == NeoplasmColonyManager.ADAPT_ANTI_TURRET;
                boolean antiWater = adapt == NeoplasmColonyManager.ADAPT_ANTI_WATER;

                int spawnerCap = 3 + hearts * 3 + NeoplasmSettings.difficulty * 2
                        + (strain == NeoplasmColonyManager.STRAIN_SWARM ? 1 : 0);
                int crafterCap = 1 + hearts + (strain == NeoplasmColonyManager.STRAIN_PLAGUE ? 1 : 0);
                int turretCap = 2 + hearts * 3 + NeoplasmSettings.difficulty * 2;
                float localThreat = NeoplasmColonyManager.getGroundThreat(team, tile);

                // 1. Resource-driven brood pods & Oxide Vat (strictly ore-fed, fairly capped per Heart!)
                Item carried = current != null ? current : items.first();
                int tier = itemTier(carried);

                if (carried != null && tier >= 0 && !adjacentToHeart()) {
                    boolean needsFirstSpawner = colony != null && colony.spawners == 0;
                    boolean needsFirstCrafter = colony != null && colony.crafters == 0 && colony.spawners >= 1;
                    boolean belowSpawnerCap = colony == null || colony.spawners < spawnerCap;
                    boolean belowCrafterCap = colony == null || colony.crafters < crafterCap;
                    float checkRange = needsFirstSpawner ? 36f : 88f;

                    boolean canBuildHere = (tier == TIER_BASE && needsFirstCrafter && belowCrafterCap)
                            || (belowSpawnerCap && !hasNearbyConsumer(carried, checkRange));

                    if (canBuildHere) {
                        Block choice = null;
                        if (tier == TIER_BASE) {
                            if (needsFirstSpawner) {
                                choice = Mathf.chance(0.6f) ? RBlocks.wormSpawner : RBlocks.renaleSpawner;
                            } else if (needsFirstCrafter && belowCrafterCap) {
                                choice = RBlocks.oxideCrafter;
                            } else {
                                boolean canGrowLeech = belowSpawnerCap && stage >= 2 && colony != null && colony.crafters > 0
                                        && Units.closestBuilding(team, x, y, 160f, b -> b.block == RBlocks.leechSpawner) == null;
                                float r = Mathf.random();
                                if (canGrowLeech && r < (airFocus || antiWater ? 0.30f : 0.18f)) {
                                    choice = RBlocks.leechSpawner;
                                } else if (belowCrafterCap && (airFocus || antiTurret) && stage >= 2 && r < 0.42f) {
                                    choice = RBlocks.oxideCrafter;
                                } else if (belowSpawnerCap && strain == NeoplasmColonyManager.STRAIN_SWARM && r < 0.68f) {
                                    choice = Mathf.chance(0.45f) ? RBlocks.miteSpawner : (Mathf.chance(0.55f) ? RBlocks.wormSpawner : RBlocks.walkySpawner);
                                } else if (belowSpawnerCap && r < 0.22f) {
                                    choice = RBlocks.miteSpawner;
                                } else if (belowSpawnerCap && r < 0.48f) {
                                    choice = RBlocks.wormSpawner;
                                } else if (belowSpawnerCap && r < 0.70f) {
                                    choice = RBlocks.renaleSpawner;
                                } else if (belowSpawnerCap && r < 0.88f) {
                                    choice = RBlocks.walkySpawner;
                                } else if (belowCrafterCap) {
                                    choice = RBlocks.oxideCrafter;
                                }
                            }
                        } else if (tier == TIER_HEAVY && belowSpawnerCap) {
                            boolean hasOxide = stage >= 2 && colony != null && colony.crafters > 0;
                            if (needsMatteAirlift(colony) && Mathf.chance(0.35f)) {
                                // Strictly ore-fed Matte Airlift Pod to rescue stranded Vesicles across cliffs/water!
                                choice = RBlocks.matteSpawner;
                            } else if (adapt == NeoplasmColonyManager.ADAPT_ANTI_FIRE) {
                                // Thermal firebreaks -> fly straight over scorched lanes!
                                choice = (hasOxide && Mathf.chance(0.55f)) ? RBlocks.kalyxSpawner : RBlocks.squidSpawner;
                            } else if (antiWater && hasOxide) {
                                // Water/cryo sprayers -> outrange them with Spire Lancers & Venom Weavers!
                                choice = Mathf.chance(0.58f) ? RBlocks.lancerSpawner : (Mathf.chance(0.5f) ? RBlocks.weaverSpawner : RBlocks.kalyxSpawner);
                            } else if (antiTurret) {
                                // Dense turret wall -> armored Mules + piercing Lancers + Weaver support
                                choice = (hasOxide && Mathf.chance(0.45f)) ? (Mathf.chance(0.65f) ? RBlocks.lancerSpawner : RBlocks.weaverSpawner) : RBlocks.muleSpawner;
                            } else if (airFocus && !siegeFocus) {
                                if (hasOxide && Mathf.chance(0.48f)) {
                                    choice = Mathf.chance(0.75f) ? RBlocks.kalyxSpawner : RBlocks.lancerSpawner;
                                } else {
                                    choice = Mathf.chance(0.78f) ? RBlocks.squidSpawner : RBlocks.muleSpawner;
                                }
                            } else if (siegeFocus) {
                                if (hasOxide && Mathf.chance(0.45f)) {
                                    choice = Mathf.chance(0.58f) ? RBlocks.lancerSpawner : RBlocks.weaverSpawner;
                                } else {
                                    choice = Mathf.chance(0.82f) ? RBlocks.muleSpawner : RBlocks.squidSpawner;
                                }
                            } else if (hasOxide && Mathf.chance(0.48f)) {
                                float hr = Mathf.random();
                                choice = hr < 0.38f ? RBlocks.lancerSpawner : (hr < 0.72f ? RBlocks.kalyxSpawner : RBlocks.weaverSpawner);
                            } else {
                                choice = Mathf.chance(0.5f) ? RBlocks.muleSpawner : RBlocks.squidSpawner;
                            }
                        } else if (tier == TIER_OXIDE && belowSpawnerCap) {
                            float r = Mathf.random();
                            boolean wantLeech = stage >= 2 && Units.closestBuilding(team, x, y, 160f, b -> b.block == RBlocks.leechSpawner) == null;
                            boolean wantWeaver = stage >= 2 && Units.closestBuilding(team, x, y, 150f, b -> b.block == RBlocks.weaverSpawner) == null;
                            if (antiTurret) {
                                // Heavy turret killbox -> Hydroclast busters + piercing Lancers + Weaver mend support!
                                if (r < 0.56f) choice = RBlocks.hydroBomberSpawner;
                                else if (stage >= 2 && r < 0.80f) choice = RBlocks.lancerSpawner;
                                else if (wantWeaver && r < 0.92f) choice = RBlocks.weaverSpawner;
                                else choice = RBlocks.kalyxSpawner;
                            } else if (antiWater) {
                                // Water sprayers -> outrange with Lancers + medics & weavers to sustain!
                                if (stage >= 2 && r < 0.46f) choice = RBlocks.lancerSpawner;
                                else if (wantLeech && r < 0.68f) choice = RBlocks.leechSpawner;
                                else if (wantWeaver && r < 0.86f) choice = RBlocks.weaverSpawner;
                                else choice = RBlocks.kalyxSpawner;
                            } else if (adapt == NeoplasmColonyManager.ADAPT_ANTI_FIRE || (airFocus && !siegeFocus)) {
                                // Firebreaks or heavy ground attrition -> aerial swarmers + flying bio-medics + hydroclasts!
                                if (wantLeech && r < 0.28f) choice = RBlocks.leechSpawner;
                                else if (stage >= 2 && r < 0.70f) choice = RBlocks.kalyxSpawner;
                                else choice = RBlocks.hydroBomberSpawner;
                            } else if (siegeFocus) {
                                if (wantWeaver && r < 0.28f) choice = RBlocks.weaverSpawner;
                                else if (stage >= 2 && r < 0.58f) choice = RBlocks.lancerSpawner;
                                else if (r < 0.86f) choice = RBlocks.hydroBomberSpawner;
                                else choice = RBlocks.kalyxSpawner;
                            } else {
                                if (wantLeech && r < 0.18f) choice = RBlocks.leechSpawner;
                                else if (wantWeaver && r < 0.36f) choice = RBlocks.weaverSpawner;
                                else if (stage >= 2 && r < 0.58f) choice = RBlocks.lancerSpawner;
                                else if (stage >= 2 && r < 0.78f) choice = RBlocks.kalyxSpawner;
                                else choice = RBlocks.hydroBomberSpawner;
                            }
                        } else if (tier == TIER_APEX && stage >= 3) {
                            // Stage 4 Apex Overmind: mature colony with 3+ Hearts & 2+ Crafters can grow at most ONE 5x5 Hive Sovereign!
                            if (stage >= 4 && colony != null && colony.sovereigns == 0
                                    && colony.hearts >= 3 && colony.crafters >= 2 && colony.totalOrgans >= 280
                                    && Mathf.chance(0.25f)) {
                                if (ReplaceToNear(RBlocks.sovereign)) {
                                    current = null;
                                    lastItemSource = null;
                                    items.clear();
                                    NeoplasmOverlay.notifyEvent(team, "Hive Sovereign Overmind has emerged!", true);
                                    super.updateBeat();
                                    return;
                                }
                            }
                            boolean nearbyApex = Units.closestBuilding(team, x, y, 200f,
                                    b -> b.block == RBlocks.palliumSpawner || b.block == RBlocks.behemothSpawner) != null;
                            if (!nearbyApex) {
                                if (adapt == NeoplasmColonyManager.ADAPT_ANTI_FIRE || (airFocus && !siegeFocus)) {
                                    // Heavy ground losses or thermal firebreaks -> deploy aerial Apex Pallium!
                                    choice = Mathf.chance(0.82f) ? RBlocks.palliumSpawner : RBlocks.behemothSpawner;
                                } else if (siegeFocus || antiTurret) {
                                    // Heavy AA losses or dense turret wall -> deploy armored ground Apex Goliath Behemoth!
                                    choice = Mathf.chance(0.82f) ? RBlocks.behemothSpawner : RBlocks.palliumSpawner;
                                } else {
                                    int palliums = team.data().countType(RUnitTypes.pallium);
                                    int behemoths = team.data().countType(RUnitTypes.behemoth);
                                    if (behemoths < palliums) {
                                        choice = RBlocks.behemothSpawner;
                                    } else if (palliums < behemoths) {
                                        choice = RBlocks.palliumSpawner;
                                    } else {
                                        choice = Mathf.chance(0.50f) ? RBlocks.behemothSpawner : RBlocks.palliumSpawner;
                                    }
                                }
                            }
                        }

                        if (choice != null && ReplaceToNear(choice)) {
                            current = null;
                            lastItemSource = null;
                            items.clear();
                            super.updateBeat();
                            return;
                        }
                    }
                }

                // 1b. Vascular Relay: grow Synapse Nodes on extended Stage 2+ arteries (earlier when countering water slowdown!)
                int synapseCap = 1 + hearts + (antiWater || strain == NeoplasmColonyManager.STRAIN_SWARM ? 1 : 0);
                int minSynapseHop = antiWater ? 10 : 16;
                if (stage >= 2 && hopDist >= minSynapseHop && carried == null && !adjacentToHeart()
                        && (colony == null || colony.synapses < synapseCap)
                        && Mathf.chance(antiWater ? 0.14f : 0.08f)) {
                    boolean nearbySynapseOrHeart = Units.closestBuilding(team, x, y, antiWater ? 175f : 220f,
                            b -> b.block == RBlocks.synapseNode || (b.block == RBlocks.heart && b.within(x, y, 140f))) != null;
                    if (!nearbySynapseOrHeart && ReplaceToNear(RBlocks.synapseNode)) {
                        super.updateBeat();
                        return;
                    }
                }

                // 2. Staggered defensive enemy-radar scans (capped fairly so tendrils don't spam free turret walls!)
                if (radarTick < 0) radarTick = tile != null ? (tile.pos() & 3) : 0;
                radarTick++;
                boolean runRadar = localThreat >= 1.2f
                        || (radarTick % 3 == 0 && countAdjacentOwnCords(tile) < 3);

                if (runRadar) {
                    // Frontline Digestive Maw (Stage 2+): eats enemy walls & salvages base ore from kills within 96px!
                    int mawCap = 1 + hearts * 2;
                    if (stage >= 2 && carried == null && !adjacentToHeart()
                            && (colony == null || colony.maws < mawCap)
                            && countAdjacentOwnCords(tile) <= 2
                            && (Units.findEnemyTile(team, x, y, 80f, Building::isValid) != null
                            || Units.closestEnemy(team, x, y, 90f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null)) {
                        boolean tooCloseMaw = Units.closestBuilding(team, x, y, 92f, b -> b.block == RBlocks.digestiveMaw) != null;
                        if (!tooCloseMaw && ReplaceTo(RBlocks.digestiveMaw)) {
                            super.updateBeat();
                            return;
                        }
                    }

                    // Frontier Spore Cyst (Stage 2+): ore-fed spore launcher lobbing Caustic Cord seeds over walls & gaps!
                    int cystCap = 1 + hearts + (strain == NeoplasmColonyManager.STRAIN_PLAGUE ? 1 : 0);
                    if (stage >= 2 && !adjacentToHeart()
                            && (colony == null || colony.cysts < cystCap)
                            && (Units.findEnemyTile(team, x, y, 210f, Building::isValid) != null
                            || localThreat >= 1.8f)) {
                        boolean tooCloseCyst = Units.closestBuilding(team, x, y, 145f, b -> b.block == RBlocks.sporeCyst) != null;
                        if (!tooCloseCyst && ReplaceToNear(RBlocks.sporeCyst)) {
                            super.updateBeat();
                            return;
                        }
                    }

                    // Frontline Chitin Carapace bio-walls (symmetrical strain caps: +2 Chitin/Anti-Turret, -2 Swarm)
                    int carapaceCap = Math.max(2, 3 + hearts * 4
                            + (strain == NeoplasmColonyManager.STRAIN_CHITIN || antiTurret ? 2 : 0)
                            - (strain == NeoplasmColonyManager.STRAIN_SWARM ? 2 : 0));
                    if (carried == null && !adjacentToHeart()
                            && (colony == null || colony.carapaces < carapaceCap)
                            && (left() == null || right() == null)
                            && countAdjacentOwnCords(tile) <= 2
                            && (localThreat >= (antiTurret ? 1.2f : 1.6f)
                            || Units.closestEnemy(team, x, y, 120f, u -> u.type.killable && u.type.hittable) != null
                            || Units.findEnemyTile(team, x, y, 120f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null)) {
                        boolean tooClose = Units.closestBuilding(team, x, y, 56f, b -> b.block == RBlocks.carapaceWall) != null;
                        if (!tooClose && ReplaceTo(RBlocks.carapaceWall)) {
                            super.updateBeat();
                            return;
                        }
                    }

                    if (Units.closestEnemy(team, x, y, 180f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null
                            || localThreat >= 2.8f) {
                        boolean tooClose = Units.closestBuilding(team, x, y, 88f, b -> b.block == RBlocks.neoplasiaBomb) != null;
                        if (!tooClose && left() == null && right() == null) {
                            if (ReplaceTo(RBlocks.neoplasiaBomb)) {
                                super.updateBeat();
                                return;
                            }
                        }
                    }

                    boolean belowTurretCap = colony == null || colony.turrets < turretCap;
                    boolean hasEconomy = colony != null && (colony.spawners >= 1 || colony.turrets < 2);
                    if (belowTurretCap && stage >= 3 && hasEconomy
                            && (Units.closestEnemy(team, x, y, 380f, u -> u.type.killable && u.type.hittable) != null
                            || Units.findEnemyTile(team, x, y, 360f, b -> b.isValid()
                            && (b instanceof Turret.TurretBuild || b.block.flags.contains(BlockFlag.core))) != null)) {
                        boolean tooClose = Units.closestBuilding(team, x, y, 300f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.pore) != null;
                        if (!tooClose && ReplaceTo(RBlocks.pore)) {
                            super.updateBeat();
                            return;
                        }
                    }

                    if (belowTurretCap && stage >= 2 && hasEconomy
                            && (Units.findEnemyTile(team, x, y, (antiTurret || antiWater) ? 275f : 265f, b -> b.isValid() && b instanceof Turret.TurretBuild) != null
                            || Units.closestEnemy(team, x, y, 255f, u -> u.type.killable && u.type.hittable && u.isGrounded()) != null
                            || Units.findEnemyTile(team, x, y, 240f, Building::isValid) != null)) {
                        boolean tooClose = Units.closestBuilding(team, x, y, (antiTurret || antiWater) ? 175f : 200f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.mortarSac) != null;
                        if (!tooClose && ReplaceTo(RBlocks.mortarSac)) {
                            super.updateBeat();
                            return;
                        }
                    }

                    if (belowTurretCap && stage >= 2
                            && (Units.closestEnemy(team, x, y, 150f, u -> u.type.killable && u.type.hittable) != null
                            || Units.findEnemyTile(team, x, y, 150f, Building::isValid) != null
                            || localThreat >= 3.5f)) {
                        boolean tooClose = Units.closestBuilding(team, x, y, 170f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.bloom) != null;
                        if (!tooClose && ReplaceTo(RBlocks.bloom)) {
                            super.updateBeat();
                            return;
                        }
                    }

                    if (belowTurretCap
                            && (Units.closestEnemy(team, x, y, 85f, u -> u.type.killable && u.type.hittable) != null
                            || Units.findEnemyTile(team, x, y, 85f, Building::isValid) != null
                            || localThreat >= 2.2f)) {
                        boolean tooClose = Units.closestBuilding(team, x, y, 100f, b -> b instanceof CausticTurret.CausticTurretBuild && b.block == RBlocks.tole) != null;
                        if (!tooClose && ReplaceTo(RBlocks.tole)) {
                            super.updateBeat();
                            return;
                        }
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

            int tier = itemTier(item);
            Seq<NeoplasmBuilding> consumers = new Seq<>(4);
            NeoplasmBuilding bestDemandCord = null;
            int bestDemandDist = NO_DEMAND;
            Seq<NeoplasmBuilding> openCords = new Seq<>(4);
            NeoplasmBuilding fallback = null;
            CordBuild swapCandidate = null;

            for (int i = 0; i < 4; i++) {
                NeoplasmBuilding dest = getNeoplasm(nearby(Mathf.mod(facingRot + i, 4)));
                if (dest == null || dest.team != team) continue;

                if (validBuilding(dest, item)) {
                    if (!(dest instanceof CordBuild)) {
                        consumers.add(dest);
                    } else {
                        int dDist = (tier >= 0) ? dest.demandDist[tier] : NO_DEMAND;
                        if (dDist < bestDemandDist && (dest != lastItemSource || dDist < this.demandDist[tier])) {
                            bestDemandDist = dDist;
                            bestDemandCord = dest;
                        }
                        if (dest != lastItemSource) {
                            openCords.add(dest);
                        } else {
                            fallback = dest;
                        }
                    }
                } else if (dest instanceof CordBuild otherCord && otherCord.current != null && otherCord.current != item) {
                    int otherTier = itemTier(otherCord.current);
                    boolean helpsThis = tier >= 0 && otherCord.demandDist[tier] < this.demandDist[tier];
                    boolean helpsOther = otherTier >= 0 && this.demandDist[otherTier] < otherCord.demandDist[otherTier];
                    if (helpsThis || helpsOther
                            || (tier >= 0 && (otherCord.downstreamDemand & (1 << tier)) != 0)
                            || (otherTier >= 0 && (this.downstreamDemand & (1 << otherTier)) != 0)) {
                        swapCandidate = otherCord;
                    }
                }
            }

            Building dest = null;
            if (consumers.size > 0) {
                dest = consumers.get(Mathf.random(0, consumers.size - 1));
            } else if (bestDemandCord != null && bestDemandDist < NO_DEMAND) {
                dest = bestDemandCord;
            } else if (openCords.size > 0) {
                dest = openCords.get(Mathf.random(0, openCords.size - 1));
            } else if (swapCandidate != null) {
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
                if (target.build == null && !CantReplace(target.block()) && passable(target, true)
                        && !NeoplasmColonyManager.isCauterized(target) && !wouldForm2x2Cord(target)) {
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
            if (liquids.get(blood) >= liquidCapacity - 0.5f) return;
            NeoplasmBuilding behind = getNeoplasm(back());
            if (behind != null && liquids.get(blood) < liquidCapacity - 0.5f) moveFromLiquid(behind, blood);

            NeoplasmBuilding left = getNeoplasm(left());
            if (left != null && liquids.get(blood) < liquidCapacity - 0.5f) moveFromLiquid(left, blood);

            NeoplasmBuilding right = getNeoplasm(right());
            if (right != null && liquids.get(blood) < liquidCapacity - 0.5f) moveFromLiquid(right, blood);
        }

        protected void drawAt(float x, float y, int bits, float rotation, Autotiler.SliceMode slice) {
            Draw.z(Layer.blockUnder);

            int safeBits = Mathf.clamp(bits, 0, tiles.length - 1);
            TextureRegion baseRegion = tiles[safeBits];
            if (baseRegion == null || !baseRegion.found()) {
                baseRegion = tiles[0] != null ? tiles[0] : region;
            }
            TextureRegion textureRegion = sliced(baseRegion, slice);

            Color pulse = activeBeatColor();
            float starveTint = previousBeat > 220f ? Mathf.clamp((previousBeat - 220f) / 360f) : 0f;
            Tmp.c1.set(Color.white).lerp(pulse, Mathf.clamp(beat - 1f));
            if (elementalSlowTimer > 0f) Tmp.c1.lerp(mindustry.content.Liquids.water.color, 0.35f);
            if (starveTint > 0f) Tmp.c1.lerp(Color.darkGray, starveTint * 0.62f);
            float color = Tmp.c1.toFloatBits();

            float xs = (xscl > 0) ? xscl + (beat - 1f) : xscl - (beat - 1f);
            float ys = (yscl > 0) ? yscl + (beat - 1f) : yscl - (beat - 1f);
            float w = textureRegion.width * textureRegion.scl() * xs;
            float h = textureRegion.height * textureRegion.scl() * -ys;
            float u = textureRegion.u, u2 = textureRegion.u2;
            float v = textureRegion.v, v2 = textureRegion.v2;
            float x0 = x - w / 2f;
            float y0 = y - h / 2f;

            boolean flipY = !(facingRot == 1);
            boolean flipX = !(facingRot == 3);

            Building bFront = front();
            Building bBack = back();
            Building bLeft = left();
            Building bRight = right();

            float stretchFactor = 6f;
            boolean hasFront = bFront instanceof NeoplasmBuilding;
            boolean hasBack = bBack instanceof NeoplasmBuilding;
            boolean hasLeft = bLeft instanceof NeoplasmBuilding;
            boolean hasRight = bRight instanceof NeoplasmBuilding;

            float stretchFront = hasFront ? (((NeoplasmBuilding) bFront).beat - 1f) * stretchFactor : 0f;
            float stretchBack = hasBack ? (((NeoplasmBuilding) bBack).beat - 1f) * stretchFactor : 0f;
            float stretchLeft = hasLeft ? (((NeoplasmBuilding) bLeft).beat - 1f) * stretchFactor : 0f;
            float stretchRight = hasRight ? (((NeoplasmBuilding) bRight).beat - 1f) * stretchFactor : 0f;

            float[] vertices = quadVertices;
            vertices[0] = x0 - ((hasLeft && !flipX) ? stretchLeft : (hasRight && flipX) ? stretchRight : 0f);
            vertices[1] = y0 + ((hasBack && !flipY) ? stretchBack : (hasFront && flipY) ? stretchFront : 0f);
            vertices[2] = color;
            vertices[3] = u;
            vertices[4] = v;
            vertices[5] = 0f;

            vertices[6] = x0 + w + ((hasLeft && !flipX) ? stretchLeft : (hasRight && flipX) ? stretchRight : 0f);
            vertices[7] = y0 + ((hasFront && !flipY) ? stretchFront : (hasBack && flipY) ? stretchBack : 0f);
            vertices[8] = color;
            vertices[9] = u2;
            vertices[10] = v;
            vertices[11] = 0f;

            vertices[12] = x0 + w + ((hasRight && !flipX) ? stretchRight : (hasLeft && flipX) ? stretchLeft : 0f);
            vertices[13] = y0 + h - ((hasFront && !flipY) ? stretchFront : (hasBack && flipY) ? stretchBack : 0f);
            vertices[14] = color;
            vertices[15] = u2;
            vertices[16] = v2;
            vertices[17] = 0f;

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
