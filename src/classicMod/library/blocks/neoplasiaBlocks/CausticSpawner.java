package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import mindustry.Vars;
import mindustry.entities.*;
import mindustry.type.*;
import mindustry.world.Tile;
import mindustry.world.consumers.ConsumeItems;

public class CausticSpawner extends NeoplasmBlock {

    public TextureRegion topRegion, ballRegion;
    public boolean selfDestruct = false;
    public float spawnTime = 60f, sclOffset = 0f;

    public Effect spawnEffect;
    public Color spawnColor;

    public UnitType spawn;

    public CausticSpawner(String name) {
        super(name);
    }

    @Override
    public void load() {
        super.load();
        topRegion = Core.atlas.find(name + "-top");
        ballRegion = Core.atlas.find(name + "-ball");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-top").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-top")};
        }
        return new TextureRegion[]{Core.atlas.find(name)};
    }

    public class CausticSpawnerBuild extends NeoplasmBuilding {
        public float progress, speedScl;

        public float fraction() {
            return spawnTime > 0f ? progress / spawnTime : 0f;
        }

        @Override
        public void draw() {
            float frac = fraction();
            drawBeat(1 + sclOffset, 1 + sclOffset, 0.25f);
            Draw.rect(region, x, y);

            drawBeat(Math.min(frac, 1f + sclOffset), Math.min(frac, 1f + sclOffset), 0.25f);
            if (ballRegion != null && ballRegion.found()) Draw.rect(ballRegion, x, y);

            drawBeat(1 + sclOffset, 1 + sclOffset, 0.25f);
            if (topRegion != null && topRegion.found()) Draw.rect(topRegion, x, y);

            Draw.reset();
        }

        public void updateEfficiency() {
            boolean hasAnyConsume = false;
            boolean satisfied = true;
            for (var consume : consumeBuilder) {
                if (consume instanceof ConsumeItems consumeItems) {
                    hasAnyConsume = true;
                    for (var itemStack : consumeItems.items) {
                        if (!items.has(itemStack.item, itemStack.amount)) {
                            satisfied = false;
                            break;
                        }
                    }
                    if (!satisfied) break;
                }
            }
            efficiency = (hasAnyConsume ? satisfied : true) ? 1f : 0f;
        }

        @Override
        public void update() {
            super.update();
            updateEfficiency();
            if (efficiency > 0) {
                progress += edelta() * speedScl;
                speedScl = Mathf.lerpDelta(speedScl, 1f, 0.05f);
            } else {
                speedScl = Mathf.lerpDelta(speedScl, 0f, 0.05f);
            }
        }

        @Override
        public void updateBeat() {
            super.updateBeat();
            growCord(pipe);
            if (progress >= spawnTime && spawn != null) {
                if (!Units.canCreate(team, spawn)) {
                    progress = spawnTime;
                    return;
                }

                consume();
                progress %= 1f;
                speedScl = 0f;

                if (!Vars.net.client()) {
                    if (spawnEffect != null) {
                        spawnEffect.at(this.x, this.y, (spawnColor != null) ? spawnColor : Color.white);
                    }
                    var unit = spawn.create(team);
                    unit.set(this);
                    unit.rotation(90f);
                    unit.add();
                }

                if (selfDestruct && tile != null) {
                    // Replace cleanly with a single cord tile bridged to an adjacent cord
                    // rather than filling the entire footprint into a solid cord clump.
                    Tile center = this.tile;
                    Tile anchor = null;
                    for (Tile neighbor : proximityTiles) {
                        if (neighbor != null && neighbor.build instanceof CausticCord.CordBuild && neighbor.build.team == team) {
                            anchor = neighbor;
                            break;
                        }
                    }

                    center.setBlock(pipe, team);
                    if (anchor != null) {
                        int cx = center.x, cy = center.y;
                        while (cx != anchor.x) {
                            cx += Integer.compare(anchor.x, cx);
                            Tile step = Vars.world.tile(cx, cy);
                            if (step != null && step.build == null && !CantReplace(step.block())
                                    && passable(step, true) && !wouldForm2x2Cord(step)) {
                                step.setBlock(pipe, team);
                            }
                        }
                        while (cy != anchor.y) {
                            cy += Integer.compare(anchor.y, cy);
                            Tile step = Vars.world.tile(cx, cy);
                            if (step != null && step.build == null && !CantReplace(step.block())
                                    && passable(step, true) && !wouldForm2x2Cord(step)) {
                                step.setBlock(pipe, team);
                            }
                        }
                    }
                }
            }
        }
    }
}
