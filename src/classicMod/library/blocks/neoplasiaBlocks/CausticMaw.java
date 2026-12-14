package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Mathf;
import arc.util.Time;
import classicMod.content.RFx;
import classicMod.content.RSounds;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.gen.*;
import mindustry.type.Item;
import mindustry.ui.Bar;
import mindustry.world.Tile;

/**
 * Animated frontline Digestive Maw organ (2x2, Stage 2+).
 * Slowly dissolves adjacent enemy structures/units within close range, and reclaims
 * 1 raw base ore into adjacent Caustic Cords whenever an enemy unit or block falls
 * within its 96px feeding zone (fair cooldown, zero free troop generation).
 */
public class CausticMaw extends NeoplasmBlock {
    public TextureRegion jawRegion;
    public float digestRange = 40f;
    public float reclaimRange = 96f;
    public float digestDamage = 14f;
    public float reclaimCooldownTicks = 90f;

    public CausticMaw(String name) {
        super(name);
        hasItems = true;
        itemCapacity = 6;
    }

    @Override
    public void load() {
        super.load();
        jawRegion = Core.atlas.find(name + "-jaw");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-jaw").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-jaw")};
        }
        return super.icons();
    }

    @Override
    public void setBars() {
        super.setBars();
        addBar("maw-digestion", (CausticMawBuild e) -> new Bar(
                () -> Core.bundle.get("bar.neoplasm-maw", "Bio-Salvage"),
                () -> Color.valueOf("8ead44"),
                () -> Mathf.clamp((float) e.items.total() / Math.max(1, itemCapacity))
        ));
    }

    public class CausticMawBuild extends NeoplasmBuilding {
        public float snapAnim = 0f;
        public float lastReclaimTime = -999f;
        public int totalReclaimed = 0;

        /** Called by NeoplasmColonyManager when an enemy unit or block dies within reclaimRange. */
        public void onNearbyEnemyDestroyed(float worldX, float worldY) {
            if (Vars.net.client() || !isValid() || !within(worldX, worldY, reclaimRange)) return;
            if (Time.time - lastReclaimTime < reclaimCooldownTicks) return;
            if (items.total() >= itemCapacity) return;

            lastReclaimTime = Time.time;
            Item salvaged = (Vars.state != null && Vars.state.rules != null && Vars.state.rules.planet == Planets.serpulo)
                    ? Items.copper
                    : Items.beryllium;
            items.add(salvaged, 1);
            totalReclaimed++;
            snapAnim = 1f;
            RFx.mawDigest.at(x, y);
            dump(salvaged);
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            return false;
        }

        @Override
        public void update() {
            super.update();
            if (snapAnim > 0f) {
                snapAnim = Math.max(0f, snapAnim - delta() / 20f);
            }
            if (grown && items.any() && timer(timerDump, 10f)) {
                dump();
            }
        }

        @Override
        public void updateBeat() {
            if (!Vars.net.client() && !NeoplasmColonyManager.isVascularShocked(team)) {
                boolean chewed = false;
                float r2 = digestRange * digestRange;
                // Dissolve nearby enemy blocks (eating through adjacent walls!)
                int tileRad = (int) Math.ceil(digestRange / Vars.tilesize);
                for (int dy = -tileRad; dy <= tileRad; dy++) {
                    for (int dx = -tileRad; dx <= tileRad; dx++) {
                        Tile t = Vars.world.tile(tile.x + dx, tile.y + dy);
                        if (t != null && t.build != null && t.isCenter()
                                && t.build.team != team && t.build.dst2(x, y) <= r2) {
                            t.build.damage(digestDamage);
                            chewed = true;
                        }
                    }
                }
                // Bite nearby enemy ground units
                final boolean[] unitHit = {false};
                Groups.unit.each(u -> {
                    if (u != null && u.isValid() && u.team != team && u.isGrounded() && u.dst2(x, y) <= r2) {
                        u.damage(digestDamage);
                        u.apply(StatusEffects.corroded, 150f);
                        unitHit[0] = true;
                    }
                });
                if (chewed || unitHit[0]) {
                    snapAnim = 1f;
                    RFx.mawDigest.at(x, y);
                    RSounds.splat.at(x, y, Mathf.random(0.75f, 1.0f), 0.45f);
                }
            }
            if (items.any()) dump();
            super.updateBeat();
        }

        @Override
        public void draw() {
            drawLivingCreep(size * 5.5f);
            float phase = Time.time + id * 13f;
            drawBeat(1f, 1f, 0.22f);
            Draw.rect(region, x, y);

            if (jawRegion != null && jawRegion.found()) {
                float idleRot = Mathf.sin(phase, 22f, 8f);
                float snapRot = snapAnim * 26f;
                float jawScl = 1.04f - snapAnim * 0.16f + Mathf.sin(phase, 14f, 0.03f);
                drawBeat(jawScl, jawScl, 0.24f);
                Draw.rect(jawRegion, x, y, idleRot + snapRot);
            }
            Draw.reset();
        }
    }
}
