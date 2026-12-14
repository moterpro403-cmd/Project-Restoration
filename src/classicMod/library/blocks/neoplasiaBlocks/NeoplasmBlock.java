package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.graphics.Color;
import arc.graphics.g2d.Draw;
import arc.math.Mathf;
import arc.math.geom.*;
import arc.struct.Seq;
import arc.util.*;
import arc.util.io.*;
import classicMod.content.*;
import classicMod.library.ai.PathfinderCustom;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.Fires;
import mindustry.entities.Puddles;
import mindustry.entities.Units;
import mindustry.entities.bullet.LiquidBulletType;
import mindustry.game.EventType;
import mindustry.gen.Building;
import mindustry.gen.Bullet;
import mindustry.gen.Puddle;
import mindustry.type.Item;
import mindustry.type.Liquid;
import mindustry.world.*;
import mindustry.world.blocks.environment.*;
import mindustry.world.meta.Attribute;

import java.util.Arrays;

public class NeoplasmBlock extends Block {

    public static final int TIER_BASE = 0;     // beryllium, copper, lead
    public static final int TIER_HEAVY = 1;    // graphite, coal, titanium
    public static final int TIER_OXIDE = 2;    // oxide (refined by Oxide Vat)
    public static final int TIER_APEX = 3;     // tungsten, thorium
    public static final int TIER_COUNT = 4;

    public static final int BIT_BERYLLIUM = 1 << TIER_BASE;
    public static final int BIT_GRAPHITE = 1 << TIER_HEAVY;
    public static final int BIT_OXIDE = 1 << TIER_OXIDE;
    public static final int BIT_TUNGSTEN = 1 << TIER_APEX;

    public static final byte NO_DEMAND = 120;
    private static int nextWaveId = 1;

    public static int allocateWaveId() {
        if (nextWaveId >= Integer.MAX_VALUE - 1024) nextWaveId = 1;
        return nextWaveId++;
    }

    public boolean source = false;
    public Color beatColor = Color.valueOf("cd6240");
    public Color adrenalBeatColor = Color.valueOf("ff5938");

    public boolean isCord = false;

    public NeoplasmBlock(String name) {
        super(name);

        update = true;
        solid = true;
        destructible = true;
        drawTeamOverlay = false;
        destroySound = breakSound = RSounds.splat;
        hasLiquids = true;
        liquidCapacity = 100f;
        liquidPressure = 10f;
    }

    /** Maps both Erekir and Serpulo ores to their Neoplasm biological tier (0..3), or -1 if unsupported. */
    public static int itemTier(Item item) {
        if (item == null) return -1;
        if (item == Items.beryllium || item == Items.copper || item == Items.lead) return TIER_BASE;
        if (item == Items.graphite || item == Items.coal || item == Items.titanium) return TIER_HEAVY;
        if (item == Items.oxide) return TIER_OXIDE;
        if (item == Items.tungsten || item == Items.thorium) return TIER_APEX;
        return -1;
    }

    public static int itemBit(Item item) {
        int tier = itemTier(item);
        return tier >= 0 ? (1 << tier) : 0;
    }

    /** Returns true if placing a cord at {@code candidate} would complete a 2x2 solid clump of cords. */
    public static boolean wouldForm2x2Cord(Tile candidate) {
        if (candidate == null) return false;
        int x = candidate.x, y = candidate.y;
        return (isCordTile(x + 1, y) && isCordTile(x, y + 1) && isCordTile(x + 1, y + 1))
                || (isCordTile(x - 1, y) && isCordTile(x, y + 1) && isCordTile(x - 1, y + 1))
                || (isCordTile(x + 1, y) && isCordTile(x, y - 1) && isCordTile(x + 1, y - 1))
                || (isCordTile(x - 1, y) && isCordTile(x, y - 1) && isCordTile(x - 1, y - 1));
    }

    public static boolean isCordTile(int x, int y) {
        Tile t = Vars.world.tile(x, y);
        return t != null && t.build instanceof CausticCord.CordBuild;
    }

    /** Computes cardinal direction (0..3) pointing outward from {@code from} toward {@code to}. */
    public static int outwardDirection(Tile from, Tile to) {
        if (from == null || to == null) return 0;
        int dx = to.x - from.x;
        int dy = to.y - from.y;
        if (Math.abs(dx) >= Math.abs(dy)) {
            return dx >= 0 ? 0 : 2;
        }
        return dy >= 0 ? 1 : 3;
    }

    /** Returns true if this tile has a drillable floor ore or touches a drillable solid wall ore. */
    public static boolean hasDrillableOreAtOrAdjacent(Tile tile) {
        if (tile == null) return false;
        if (tile.drop() != null && RVars.canDrill(tile.drop())) return true;
        for (int d = 0; d < 4; d++) {
            Tile wall = tile.nearby(d);
            if (wall != null && wall.solid() && wall.wallDrop() != null && RVars.canDrill(wall.wallDrop())) {
                return true;
            }
        }
        return false;
    }

    public class NeoplasmBuilding extends Building {
        Block pipe = RBlocks.cord;
        Block core = RBlocks.heart;
        Block drill = RBlocks.neoplasiaDrill;

        float drain = 0.25f;

        public float previousBeat = 0f;
        /** Heartbeat hop distance from nearest living Cardius Heart. */
        public int hopDist = 999;
        /** Bitmask of item tiers demanded anywhere in the connected network. */
        public int downstreamDemand = 0;
        /** Omnidirectional shortest-hop distance (0..120) to nearest hungry consumer for each item tier. */
        public final byte[] demandDist = new byte[]{NO_DEMAND, NO_DEMAND, NO_DEMAND, NO_DEMAND};

        Liquid blood = Liquids.neoplasm;
        public Seq<Tile> proximityTiles = new Seq<>();

        boolean grown = false, initalized = false;
        float beat = 1, beatTimer = 0, priority = 0, deathTimer = 0, timer = 0, delayTimer = 0;
        boolean ready = false, alreadyBeat = false, grow = false, reset = false;
        int lastWaveId = 0, pendingWaveId = 0;
        float sinceLastBeat = 999f;
        boolean pendingAfterBeat = false;
        /** Remaining ticks of water/cryofluid caustic slowdown. */
        public float elementalSlowTimer = 0f;
        /** Last Time.time this organ took fire/slag thermal damage (triggers tile cauterization on death). */
        public float lastThermalHitTime = -999f;

        public boolean isElementallySlowed() {
            return elementalSlowTimer > 0f;
        }

        /** Override in consumers (CausticSpawner / CausticCrafter) to advertise wanted item tier bits. */
        public int getLocalDemandMask() {
            return 0;
        }

        /** Updates omnidirectional shortest-hop demand gradient in O(1) per beat. */
        public void refreshDemandSignal() {
            int localMask = getLocalDemandMask();
            int combinedMask = localMask;
            for (int tier = 0; tier < TIER_COUNT; tier++) {
                if ((localMask & (1 << tier)) != 0) {
                    demandDist[tier] = 0;
                } else {
                    int best = NO_DEMAND;
                    for (int i = 0; i < proximity.size; i++) {
                        Building other = proximity.get(i);
                        if (other instanceof NeoplasmBuilding nb && nb.team == team) {
                            int d = nb.demandDist[tier] + 1;
                            if (d < best) best = d;
                        }
                    }
                    demandDist[tier] = (byte) Math.min(best, NO_DEMAND);
                    if (best < NO_DEMAND) combinedMask |= (1 << tier);
                }
            }
            downstreamDemand = combinedMask;
        }

        @Override
        public void draw() {
            drawBeat(1, 1);
            super.draw();
            Draw.reset();
        }

        public boolean isSource() {
            return source;
        }

        @Override
        public boolean acceptLiquid(Building source, Liquid liquid) {
            return liquid == blood;
        }

        public void drawBeat(float xscl, float yscl) {
            drawBeat(xscl, yscl, 1);
        }

        public Color activeBeatColor() {
            return NeoplasmColonyManager.isAdrenalActive(team) ? adrenalBeatColor : beatColor;
        }

        public void drawBeat(float xscl, float yscl, float offsetSclBeat) {
            float xs = (xscl > 0) ? xscl + ((beat - 1f) * offsetSclBeat) : xscl - ((beat - 1f) * offsetSclBeat);
            float ys = (yscl > 0) ? yscl + ((beat - 1f) * offsetSclBeat) : yscl - ((beat - 1f) * offsetSclBeat);
            Draw.scl(xs, ys);
            Color pulse = activeBeatColor();
            float starveTint = !source && previousBeat > 220f ? Mathf.clamp((previousBeat - 220f) / 360f) : 0f;
            Tmp.c1.set(Color.white).lerp(pulse, Mathf.clamp(beat - 1f));
            if (elementalSlowTimer > 0f) Tmp.c1.lerp(Liquids.water.color, 0.35f);
            if (starveTint > 0f) Tmp.c1.lerp(Color.darkGray, starveTint * 0.62f);
            Draw.color(Tmp.c1);
        }

        public void drawLivingCreep(float radius) {
            if (Vars.headless || radius <= 2f) return;
            float zPrev = Draw.z();
            Draw.z(mindustry.graphics.Layer.blockUnder - 0.1f);
            float pulse = Mathf.clamp(beat - 1f);
            float phase = Time.time * 0.03f + (id & 31);
            Draw.color(Color.valueOf("51090f"), 0.24f + pulse * 0.10f);
            arc.graphics.g2d.Fill.circle(x, y, radius * (0.94f + pulse * 0.08f));
            Draw.color(Color.valueOf("77252b"), 0.18f + pulse * 0.10f);
            for (int k = 0; k < 5; k++) {
                float a = k * 72f + (id * 29 % 72) + Mathf.sin(phase + k, 1f, 4f);
                float dist = radius * 0.56f;
                arc.graphics.g2d.Fill.circle(
                        x + arc.math.Angles.trnsx(a, dist),
                        y + arc.math.Angles.trnsy(a, dist),
                        radius * 0.34f
                );
            }
            Draw.color();
            Draw.z(zPrev);
        }

        public NeoplasmBuilding getNeoplasm(Building building) {
            if (building instanceof NeoplasmBuilding cordBuild) {
                return cordBuild;
            }
            return null;
        }

        public Tile nearbyXY(int dx, int dy) {
            return Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
        }

        public Tile nearbyTile(int rotation, int offsetTrns) {
            int trns = block.size / 2 + 1 + offsetTrns;
            int dx = Geometry.d4(rotation).x * trns, dy = Geometry.d4(rotation).y * trns;
            return Vars.world.tile(tile.x + dx, tile.y + dy);
        }

        public Tile nearbyTile(int rotation) {
            return nearbyTile(rotation, 0);
        }

        public boolean isPassableFloor(Tile tile) {
            if (tile == null || tile.floor() == null) return false;
            Floor floor = tile.floor();
            if (floor.isDeep()) return false;
            if (!floor.isLiquid && floor.liquidDrop == null) return true;
            // Stage 4 Deep-Root Mycelium mutation can root cords across shallow water (still blocked by deep water & slag!)
            return floor.liquidDrop != Liquids.slag
                    && NeoplasmColonyManager.hasMutation(team, 3, NeoplasmColonyManager.MUT_DEEP_ROOTS);
        }

        public boolean passable(Tile tile, boolean checkWall) {
            return passable(tile, checkWall, false);
        }

        public boolean passable(Tile tile, boolean checkWall, boolean checkOre) {
            if (tile == null || !isPassableFloor(tile)) return false;

            Block block = tile.block();
            if (block == null) return false;
            if (block instanceof StaticWall) return false;
            if (block.solid && !(block instanceof NeoplasmBlock)) return false;

            return block == Blocks.air
                    || block instanceof SteamVent
                    || block instanceof Prop
                    || block instanceof NeoplasmBlock;
        }

        public boolean CantReplace(Block block) {
            return block == null
                    || block instanceof NeoplasmBlock
                    || block instanceof StaticWall
                    || (block != Blocks.air && block.solid);
        }

        /** Corrode adjacent enemy structures touching this living Neoplasm organ. */
        public boolean corrodeAdjacentEnemies(float damage) {
            if (tile == null) return false;
            boolean corrodedAny = false;
            Building lastDamaged = null;
            for (int i = 0; i < proximityTiles.size; i++) {
                Tile adj = proximityTiles.get(i);
                if (adj == null) continue;
                Building other = adj.build;
                if (other != null && other.isValid() && other.team != team && other != lastDamaged) {
                    lastDamaged = other;
                    other.damage(damage);
                    if (Mathf.chance(0.45f)) {
                        RFx.causticCorrode.at(
                                (this.x + other.x) * 0.5f,
                                (this.y + other.y) * 0.5f
                        );
                    }
                    corrodedAny = true;
                }
            }
            return corrodedAny;
        }

        public void coverVent(Block replacmentBlock, Block cordPlacement) {
            if (this.tile == null || this.tile.floor() == null) return;
            float steam = 0;
            if (this.tile.floor().attributes.get(Attribute.steam) >= 1) {
                for (int dy = -1; dy < 2; dy++) {
                    for (int dx = -1; dx < 2; dx++) {
                        Tile other = Vars.world.tile(this.tile.x + dx, this.tile.y + dy);
                        if (other != null && isPassableFloor(other)
                                && (other.build == null || other.build instanceof CausticCord.CordBuild)
                                && !(other.block() instanceof StaticWall) && !other.solid()) {
                            steam += other.floor().attributes.get(Attribute.steam);
                            if (other.floor().attributes.get(Attribute.steam) >= 1) {
                                if (other.build == null) other.setBlock(cordPlacement, team, rotation);
                            }
                        }
                    }
                }
            }
            if (steam >= 9f) {
                Tile replacement = Vars.world.tile(this.tile.x, this.tile.y);
                if (replacement != null) {
                    replacement.setBlock(replacmentBlock, team, rotation);
                    RFx.adrenalPulse.at(replacement.worldx(), replacement.worldy());
                }
            }
        }

        public boolean canFitBlockAt(Tile anchor, Block toBlock) {
            if (anchor == null || toBlock == null) return false;
            int size = toBlock.size;
            int offset = -(size - 1) / 2;
            for (int dx = offset; dx < offset + size; dx++) {
                for (int dy = offset; dy < offset + size; dy++) {
                    Tile target = Vars.world.tile(anchor.x + dx, anchor.y + dy);
                    if (target == null || !isPassableFloor(target)
                            || target.block() instanceof StaticWall) {
                        return false;
                    }
                    boolean clear = target.block() instanceof AirBlock
                            || target.block() instanceof CausticCord
                            || (!target.solid() && target.build == null)
                            || target.build == this;
                    if (!clear) return false;
                }
            }
            return true;
        }

        public boolean ReplaceTo(Block toBlock) {
            if (toBlock == null || this.tile == null) return false;
            if (canFitBlockAt(this.tile, toBlock)) {
                this.tile.setBlock(toBlock, team, rotation);
                return this.tile.block() == toBlock;
            }
            return false;
        }

        /**
         * Places {@code toBlock} centered on this tile, or shifts by +-1 tile if the exact
         * center overlaps a wall or adjacent organ (e.g., right beside a Caustic Extractor).
         */
        public boolean ReplaceToNear(Block toBlock) {
            if (ReplaceTo(toBlock)) return true;
            if (toBlock == null || this.tile == null) return false;
            for (int r = 1; r <= 1; r++) {
                for (Point2 p : Geometry.d8) {
                    Tile candidate = Vars.world.tile(this.tile.x + p.x * r, this.tile.y + p.y * r);
                    if (candidate != null && canFitBlockAt(candidate, toBlock)) {
                        candidate.setBlock(toBlock, team, rotation);
                        if (candidate.block() == toBlock) return true;
                    }
                }
            }
            return false;
        }

        /**
         * Tries all 4 valid 2x2 drill anchors covering this cord tile to mine either a floor ore
         * patch (even irregular/edge tiles!) OR a solid wall ore on ANY of the 4 sides (N/S/E/W).
         */
        public boolean tryPlaceDrillHere() {
            if (this.tile == null) return false;

            // Fast O(1) check FIRST before any spatial quadtree lookup!
            boolean hasFloorOre = tile.drop() != null && RVars.canDrill(tile.drop());
            boolean hasWallOre = false;
            if (!hasFloorOre) {
                for (int d = 0; d < 4; d++) {
                    Tile wall = tile.nearby(d);
                    if (wall != null && wall.solid() && wall.wallDrop() != null && RVars.canDrill(wall.wallDrop())) {
                        hasWallOre = true;
                        break;
                    }
                }
            }
            if (!hasFloorOre && !hasWallOre) return false;

            var colony = NeoplasmColonyManager.get(team);
            if (colony != null) {
                int drillCap = 4 + Math.max(1, colony.hearts) * 3 + NeoplasmSettings.difficulty * 2;
                if (colony.drills >= drillCap) return false;
            }

            if (Units.closestBuilding(team, x, y, 32f, b -> b.block == RBlocks.neoplasiaDrill) != null) {
                return false;
            }

            // A 2x2 drill placed at anchor (ax, ay) occupies (ax..ax+1, ay..ay+1).
            // The 4 anchors that include (tile.x, tile.y) are (x,y), (x-1,y), (x,y-1), (x-1,y-1).
            Tile bestAnchor = null;
            int bestScore = 0;
            for (int dy = 0; dy >= -1; dy--) {
                for (int dx = 0; dx >= -1; dx--) {
                    Tile anchor = Vars.world.tile(tile.x + dx, tile.y + dy);
                    if (anchor == null || !canFitBlockAt(anchor, drill)) continue;

                    int floorOreCount = 0;
                    int wallOreCount = 0;
                    for (int oy = 0; oy < 2; oy++) {
                        for (int ox = 0; ox < 2; ox++) {
                            Tile sub = Vars.world.tile(anchor.x + ox, anchor.y + oy);
                            if (sub != null && sub.drop() != null && RVars.canDrill(sub.drop())) {
                                floorOreCount++;
                            }
                        }
                    }
                    for (int r = 0; r < 4; r++) {
                        for (int i = 0; i < 2; i++) {
                            drill.nearbySide(anchor.x, anchor.y, r, i, Tmp.p1);
                            Tile edge = Vars.world.tile(Tmp.p1.x, Tmp.p1.y);
                            if (edge != null && edge.solid() && edge.wallDrop() != null
                                    && RVars.canDrill(edge.wallDrop())) {
                                wallOreCount++;
                            }
                        }
                    }

                    int score = floorOreCount * 2 + wallOreCount * 2;
                    if (score > bestScore) {
                        bestScore = score;
                        bestAnchor = anchor;
                    }
                }
            }

            if (bestAnchor != null && bestScore > 0) {
                bestAnchor.setBlock(drill, team, 0);
                return bestAnchor.block() == drill;
            }
            return false;
        }

        public void coverOre(Block replacmentBlock) {
            tryPlaceDrillHere();
        }

        public void growCord(Block block) {
            if (!isCord && !proximityTiles.isEmpty()) {
                int start = Mathf.random(0, proximityTiles.size - 1);
                for (int i = 0; i < proximityTiles.size; i++) {
                    Tile target = proximityTiles.get((start + i) % proximityTiles.size);
                    if (target != null && target.build == null && !CantReplace(target.block())
                            && passable(target, true, true) && !wouldForm2x2Cord(target)) {
                        int adjCords = 0;
                        for (int d = 0; d < 4; d++) {
                            Tile adj = target.nearby(d);
                            if (adj != null && adj.build instanceof CausticCord.CordBuild && adj.build.team == team) {
                                adjCords++;
                            }
                        }
                        if (adjCords > 0) continue;

                        target.setBlock(block, team);
                        if (target.build instanceof CausticCord.CordBuild cordBuild) {
                            int dir = outwardDirection(this.tile, target);
                            cordBuild.facingRot = dir;
                            cordBuild.hopDist = this.hopDist + 1;
                            // Bias initial tendrils heavily toward ores (50%) so mining & troop production start quickly!
                            float r = Mathf.random();
                            cordBuild.task = r < 0.50f ? PathfinderCustom.fieldOres
                                    : (r < 0.80f ? PathfinderCustom.fieldVent
                                    : PathfinderCustom.fieldCore);
                        }
                        break;
                    }
                }
            }
            grow = false;
        }

        @Override
        public void updateProximity() {
            proximityTiles.clear();
            Point2[] nearby = Edges.getEdges(size);
            for (Point2 point : nearby) {
                Tile other = Vars.world.tile(tile.x + point.x, tile.y + point.y);
                if (other != null) {
                    proximityTiles.add(other);
                }
            }

            super.updateProximity();
        }

        /** Delivers a frame-rate-independent heartbeat pulse directly to this organ. */
        public void receivePulse(int waveId, int newHop) {
            if (source) return;
            if (waveId <= lastWaveId || waveId <= pendingWaveId) return;

            // Always reset starvation clock on receiving a live Heart wave (even while maturing or in brief cooldown).
            previousBeat = 0f;
            hopDist = Math.min(998, newHop);

            if (!grown) {
                lastWaveId = waveId;
                return;
            }
            float baseRefractory = NeoplasmColonyManager.isAdrenalActive(team) ? 28f : 44f;
            float refractory = Mathf.clamp(baseRefractory / NeoplasmSettings.effectiveSpeed(), 12f, 95f);
            if (sinceLastBeat < refractory) {
                // Biological refractory period: multiple Hearts boost reach & resilience without multiplying
                // heartbeat speed by N-times across the shared vein network!
                lastWaveId = waveId;
                return;
            }
            pendingWaveId = waveId;
            ready = true;
            grow = true;
            beatTimer = 0f;
        }

        /** Forwards the current heartbeat wave to all touching same-team Neoplasm organs. */
        public void propagatePulse(int waveId) {
            if (waveId <= 0) return;
            for (int i = 0; i < proximity.size; ++i) {
                Building other = proximity.get(i);
                if (other instanceof NeoplasmBuilding nb && nb.team == team && !nb.isSource()) {
                    nb.receivePulse(waveId, this.hopDist + 1);
                }
            }
        }

        public void updateBeat() {
            previousBeat = 0f;
            refreshDemandSignal();

            if (health < maxHealth) {
                float healFrac = NeoplasmColonyManager.isAdrenalActive(team) ? 0.025f : 0.008f;
                heal(maxHealth * healFrac);
            }
        }

        public void updateAfterBeat() {

        }

        public boolean deathImminent() {
            return !source && previousBeat >= 600f;
        }

        @Override
        public boolean collision(Bullet bullet) {
            if (bullet != null && bullet.type != null && NeoplasmSettings.elementalCounterplay) {
                var bt = bullet.type;
                Liquid liq = bt instanceof LiquidBulletType lbt ? lbt.liquid : bt.puddleLiquid;
                boolean isWater = liq == Liquids.water || liq == Liquids.cryofluid
                        || bt.status == StatusEffects.wet || bt.status == StatusEffects.freezing;
                boolean isThermal = bt.makeFire
                        || liq == Liquids.slag
                        || bt.status == StatusEffects.burning
                        || bt.status == StatusEffects.melting;

                boolean hydrophobic = NeoplasmColonyManager.hasMutation(team, 1, NeoplasmColonyManager.MUT_HYDROPHOBIC);
                boolean symbiosis = NeoplasmColonyManager.hasMutation(team, 2, NeoplasmColonyManager.MUT_SYMBIOSIS);

                if (isThermal) {
                    lastThermalHitTime = Time.time;
                    NeoplasmColonyManager.recordThermalHit(team, 1.4f);
                    if (bullet.damage > 0f) {
                        float mult = symbiosis ? 0.40f : 0.25f; // Chitin Symbiosis trade-off: +15% thermal burn vulnerability
                        damage(bullet.damage * mult);
                    }
                }
                if (isWater) {
                    float slowDur = hydrophobic ? 108f : 180f; // Hydrophobic Bark: -40% water slow & reaction damage
                    elementalSlowTimer = Math.max(elementalSlowTimer, slowDur);
                    NeoplasmColonyManager.recordWaterHit(team, 1.4f);
                    float extra = Math.max(4f, bullet.damage * 0.35f) * (hydrophobic ? 0.60f : 1f);
                    damage(extra);
                    if (Mathf.chance(0.4f)) {
                        RFx.waterCausticReact.at(x + Mathf.range(4f), y + Mathf.range(4f));
                    }
                }
            }
            return super.collision(bullet);
        }

        private void processEnvironmentalCounterplay() {
            if (!NeoplasmSettings.elementalCounterplay || tile == null || Vars.net.client()) return;
            boolean hydrophobic = NeoplasmColonyManager.hasMutation(team, 1, NeoplasmColonyManager.MUT_HYDROPHOBIC);
            boolean symbiosis = NeoplasmColonyManager.hasMutation(team, 2, NeoplasmColonyManager.MUT_SYMBIOSIS);

            Puddle puddle = Puddles.get(tile);
            if (puddle != null && puddle.liquid != null && puddle.amount > 1.5f) {
                if (puddle.liquid == Liquids.water || puddle.liquid == Liquids.cryofluid) {
                    elementalSlowTimer = Math.max(elementalSlowTimer, hydrophobic ? 72f : 120f);
                    NeoplasmColonyManager.recordWaterHit(team, 0.7f);
                    float reactDmg = (puddle.liquid == Liquids.cryofluid ? 8f : 6f) * (hydrophobic ? 0.60f : 1f);
                    puddle.amount = Math.max(0f, puddle.amount - 2.5f);
                    if (Mathf.chance(0.35f)) {
                        RFx.waterCausticReact.at(x, y);
                    }
                    damage(reactDmg);
                    if (!isValid() || tile == null || tile.build != this) return;
                } else if (puddle.liquid == Liquids.slag) {
                    lastThermalHitTime = Time.time;
                    NeoplasmColonyManager.recordThermalHit(team, 0.8f);
                    damage(symbiosis ? 14f : 12f);
                    if (!isValid() || tile == null || tile.build != this) return;
                }
            }

            if (Fires.has(tile.x, tile.y)) {
                lastThermalHitTime = Time.time;
                NeoplasmColonyManager.recordThermalHit(team, 0.8f);
                damage(symbiosis ? 11.5f : 10f);
            }
        }

        public void death() {
            Tile deadTile = this.tile;
            boolean thermalKill = NeoplasmSettings.elementalCounterplay
                    && deadTile != null
                    && !Vars.net.client()
                    && (Time.time - lastThermalHitTime < 180f
                        || Fires.has(deadTile.x, deadTile.y)
                        || Puddles.hasLiquid(deadTile, Liquids.slag));

            Fx.neoplasiaSmoke.at(this.x + Mathf.random(1), this.y + Mathf.random(1));
            if (deadTile != null) Events.fire(new EventType.BlockDestroyEvent(deadTile));

            if (thermalKill) {
                int cautRadius = block.size >= 3 ? 1 : 0;
                float dur = NeoplasmColonyManager.hasMutation(team, 3, NeoplasmColonyManager.MUT_DEEP_ROOTS)
                        ? NeoplasmColonyManager.CAUTERIZE_DURATION * 0.65f
                        : NeoplasmColonyManager.CAUTERIZE_DURATION;
                NeoplasmColonyManager.cauterizeRadius(deadTile.x, deadTile.y, cautRadius, dur);
                RFx.thermalCauterize.at(this.x, this.y);
            }

            if (this.block.hasLiquids && Vars.state.rules.damageExplosions) {
                this.liquids.each((liquid, amountx) -> {
                    float splash = Mathf.clamp(liquidCapacity / 4.0F, 0.0F, 10.0F);
                    for (int i = 0; (float) i < Mathf.clamp(amountx / 5.0F, 0.0F, 24.0F); ++i) {
                        Time.run((float) i / 2.0F, () -> {
                            Tile other = Vars.world.tileWorld(
                                    this.x + (float) Mathf.range(this.block.size * 8 / 2),
                                    this.y + (float) Mathf.range(this.block.size * 8 / 2)
                            );
                            if (other != null) {
                                Puddles.deposit(other, liquid, splash);
                            }
                        });
                    }
                });
            }

            destroySound.at(this);

            if (deadTile != null && deadTile != Vars.emptyTile) {
                deadTile.remove();
            }

            this.remove();
            this.afterDestroyed();
        }

        @Override
        public void killed() {
            death();
            super.killed();
        }

        public float moveFromLiquid(Building from, Liquid liquid) {
            Building next = this;
            if (from == null) return 0.0F;
            next = next.getLiquidDestination(from, liquid);
            if (next.team == from.team && next.block.hasLiquids && from.liquids.get(liquid) > 0.1F) {
                float ofract = next.liquids.get(liquid) / next.block.liquidCapacity;
                float fract = from.liquids.get(liquid) / from.block.liquidCapacity * from.block.liquidPressure;
                float flow = Math.min(Mathf.clamp(fract - ofract) * from.block.liquidCapacity, from.liquids.get(liquid));
                flow = Math.min(flow, next.block.liquidCapacity - next.liquids.get(liquid));
                if (flow > 0.0F && ofract <= fract && next.acceptLiquid(from, liquid)) {
                    next.handleLiquid(from, liquid, flow);
                    from.liquids.remove(liquid, flow);
                    return flow;
                }
            }
            return 0.0F;
        }

        public void takeBlood() {
            if (source || liquids.get(blood) >= liquidCapacity - 0.5f) return;
            for (int i = 0; i < proximity.size; ++i) {
                Building other = proximity.get(i);
                if (other instanceof NeoplasmBuilding neoplasmBuilding && other.team == team) {
                    if (!neoplasmBuilding.deathImminent()) {
                        float needed = liquidCapacity - liquids.get(blood);
                        if (needed <= 0.5f) return;
                        float amount = Math.min(needed, neoplasmBuilding.liquids.get(blood));
                        if (amount > 0f) {
                            neoplasmBuilding.liquids.remove(blood, amount);
                            liquids.add(blood, amount);
                        }
                    }
                }
            }
        }

        public boolean isGrown() {
            return grown;
        }

        @Override
        public void update() {
            super.update();

            float dt = delta();
            timer += dt;
            previousBeat += dt;
            sinceLastBeat += dt;
            if (elementalSlowTimer > 0f) {
                elementalSlowTimer = Math.max(0f, elementalSlowTimer - dt);
            }
            if (timer >= 8f) {
                timer = 0f;
                takeBlood();
                processEnvironmentalCounterplay();
                if (!isValid() || tile == null || tile.build != this) return;
                if (!source && grown && previousBeat > 220f && Mathf.chance(0.28f)) {
                    RFx.veinNecrosis.at(x, y);
                }
            }

            if (grown) {
                if (deathImminent()) deathTimer += dt;
                else deathTimer = 0;
                if (!source && deathTimer >= 5f) {
                    death();
                    return;
                }

                boolean pulsedThisFrame = false;
                if (ready && !source) {
                    beatTimer += dt;
                    float hopDelay = Mathf.clamp(3f / NeoplasmSettings.effectiveSpeed(), 1.2f, 6f);
                    if (NeoplasmColonyManager.hasMutation(team, 1, NeoplasmColonyManager.MUT_VASCULAR)) {
                        hopDelay *= 0.84f; // Vascular Overdrive: +18% faster vascular ore pulse tempo
                    }
                    if (NeoplasmColonyManager.isVascularShocked(team)) {
                        hopDelay *= 1.65f; // Sovereign Collapse: colony-wide Vascular Shock slowdown
                    }
                    if (elementalSlowTimer > 0f) hopDelay *= 1.8f;
                    if (beatTimer >= hopDelay) {
                        if (priority > 0) priority -= 1;
                        beatTimer = 0f;
                        ready = false;
                        lastWaveId = pendingWaveId;
                        sinceLastBeat = 0f;
                        beat = 1.5f;
                        pendingAfterBeat = true;
                        pulsedThisFrame = true;

                        propagatePulse(lastWaveId);
                        updateBeat();
                        if (!isValid() || tile == null || tile.build != this) return;
                    }
                }

                if (!pulsedThisFrame) {
                    if (beat > 1.06f) {
                        beat = Math.max(1f, beat - dt * 0.13f);
                    }
                    if (beat <= 1.06f) {
                        beat = 1f;
                        if (pendingAfterBeat) {
                            pendingAfterBeat = false;
                            updateAfterBeat();
                        }
                    }
                }
            } else {
                if (this.tile != null && this.tile.floor() != null && this instanceof CausticCord.CordBuild) {
                    if (isCord && tryPlaceDrillHere()) {
                        return;
                    }
                    if (isCord && this.tile.floor().attributes.get(Attribute.steam) >= 1) {
                        coverVent(core, pipe);
                        if (!isValid() || tile.build != this) return;
                    }
                }
                if (!initalized) {
                    beat = (float) -block.size / (block.size + 1.25f);
                    initalized = true;
                } else {
                    beat = Mathf.lerpDelta(beat, 1f, 0.1f);
                    if (beat >= 0.95f) {
                        beat = 1f;
                        ready = alreadyBeat = grow = false;
                        beatTimer = 0f;
                        previousBeat = 0f;
                        grown = true;
                    }
                }
            }
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.bool(grown);
            write.bool(initalized);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            grown = read.bool();
            initalized = read.bool();
            lastWaveId = 0;
            pendingWaveId = 0;
            previousBeat = 0f;
            sinceLastBeat = 999f;
            pendingAfterBeat = false;
            Arrays.fill(demandDist, NO_DEMAND);
        }
    }
}
