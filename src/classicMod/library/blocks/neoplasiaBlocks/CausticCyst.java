package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
import arc.math.Angles;
import arc.math.Mathf;
import arc.util.Time;
import arc.util.io.*;
import classicMod.content.*;
import mindustry.Vars;
import mindustry.content.*;
import mindustry.entities.*;
import mindustry.entities.bullet.ArtilleryBulletType;
import mindustry.game.Team;
import mindustry.gen.*;
import mindustry.graphics.Pal;
import mindustry.type.Item;
import mindustry.ui.Bar;
import mindustry.world.Tile;

/**
 * Living forward infection-seeder organ (2x2, Stage 2+).
 * Consumes mined base/heavy ore to swell a pressurized spore sac and lob arcing
 * Living Spore Pods over walls/gaps, splashing corrosion and rooting a fresh Caustic Cord
 * on clean, un-cauterized ground!
 */
public class CausticCyst extends NeoplasmBlock {
    public TextureRegion sacRegion;
    public float range = 220f;
    public int chargeBeats = 6;
    public int orePerShot = 2;
    public ArtilleryBulletType sporeBullet;

    public CausticCyst(String name) {
        super(name);
        hasItems = true;
        itemCapacity = 6;

        sporeBullet = new ArtilleryBulletType(3.1f, 32f) {{
            width = 11f;
            height = 11f;
            lifetime = 74f;
            splashDamage = 32f;
            splashDamageRadius = 26f;
            scaleLife = true;
            collidesTiles = false;
            collides = false;
            collidesAir = false;
            status = StatusEffects.corroded;
            statusDuration = 160f;
            frontColor = Color.valueOf("92dd7e");
            backColor = Color.valueOf("c370c9");
            trailColor = Color.valueOf("8ead44");
            trailEffect = Fx.neoplasiaSmoke;
            trailChance = 0.28f;
            hitEffect = despawnEffect = RFx.sporeCystSeed;
            puddleLiquid = Liquids.neoplasm;
            puddles = 3;
            puddleAmount = 12f;
            puddleRange = 10f;
        }
            @Override
            public void hit(Bullet b, float x, float y) {
                super.hit(b, x, y);
                trySeedInfection(b.team, x, y);
            }

            @Override
            public void despawned(Bullet b) {
                super.despawned(b);
                trySeedInfection(b.team, b.x, b.y);
            }
        };
    }

    /** Plants at most 1 living CausticCord root seed at impact if clean, passable, un-cauterized, and near colony territory. */
    public static void trySeedInfection(Team team, float worldX, float worldY) {
        if (Vars.net.client() || Vars.world == null || team == null || RBlocks.cord == null) return;
        var st = NeoplasmColonyManager.get(team);
        if (st != null && st.cords > 1400) return;

        Tile center = Vars.world.tileWorld(worldX, worldY);
        if (center == null) return;

        // Require an existing friendly organ within 34 tiles (272px) so spores bridge walls/rivers without teleporting across the map
        if (Units.closestBuilding(team, worldX, worldY, 272f, b -> b instanceof NeoplasmBuilding) == null) {
            return;
        }

        Tile chosen = findSeedTile(team, center);
        if (chosen != null) {
            chosen.setBlock(RBlocks.cord, team, 0);
            RFx.sporeCystSeed.at(chosen.worldx(), chosen.worldy());
        }
    }

    private static Tile findSeedTile(Team team, Tile center) {
        Tile[] candidates = new Tile[]{
                center,
                center.nearby(0), center.nearby(1), center.nearby(2), center.nearby(3)
        };
        for (Tile t : candidates) {
            if (t == null || t.floor() == null) continue;
            if (t.block() != Blocks.air && !t.block().replaceable) continue;
            if (t.solid() || t.build != null) continue;
            if (t.floor().isDeep() || t.floor().isLiquid || t.floor().liquidDrop != null) continue;
            if (NeoplasmColonyManager.isCauterized(t)) continue;
            if (NeoplasmBlock.wouldForm2x2Cord(t)) continue;
            return t;
        }
        return null;
    }

    @Override
    public void load() {
        super.load();
        sacRegion = Core.atlas.find(name + "-sac");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-sac").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-sac")};
        }
        return super.icons();
    }

    @Override
    public void setBars() {
        super.setBars();
        addBar("cyst-charge", (CausticCystBuild e) -> new Bar(
                () -> Core.bundle.get("bar.neoplasm-cyst", "Spore Pressure"),
                () -> Color.valueOf("92dd7e"),
                () -> Mathf.clamp((float) e.charge / Math.max(1, chargeBeats))
        ));
    }

    public class CausticCystBuild extends NeoplasmBuilding {
        public int charge = 0;
        public float launchRecoil = 0f;

        private int storedFuel() {
            return items.get(Items.beryllium) + items.get(Items.copper) + items.get(Items.lead)
                    + items.get(Items.graphite) + items.get(Items.coal) + items.get(Items.titanium);
        }

        private void consumeFuel(int amount) {
            int rem = amount;
            Item[] order = {Items.beryllium, Items.copper, Items.lead, Items.graphite, Items.coal, Items.titanium};
            for (Item it : order) {
                if (rem <= 0) break;
                int avail = items.get(it);
                if (avail > 0) {
                    int take = Math.min(rem, avail);
                    items.remove(it, take);
                    rem -= take;
                }
            }
        }

        @Override
        public boolean acceptItem(Building source, Item item) {
            int tier = itemTier(item);
            return (tier == TIER_BASE || tier == TIER_HEAVY) && storedFuel() < itemCapacity;
        }

        @Override
        public int getLocalDemandMask() {
            return storedFuel() < itemCapacity ? (BIT_BERYLLIUM | BIT_GRAPHITE) : 0;
        }

        @Override
        public void update() {
            super.update();
            if (launchRecoil > 0f) {
                launchRecoil = Math.max(0f, launchRecoil - delta() / 22f);
            }
        }

        @Override
        public void updateBeat() {
            int reqBeats = NeoplasmColonyManager.isAdrenalActive(team)
                    ? Math.max(3, chargeBeats - 2)
                    : chargeBeats;
            if (isElementallySlowed() || NeoplasmColonyManager.isVascularShocked(team)) reqBeats += 2;

            if (storedFuel() >= orePerShot) {
                if (charge < reqBeats) {
                    charge++;
                }
                if (charge >= reqBeats && !Vars.net.client()) {
                    Posc target = findSporeTarget();
                    if (target != null) {
                        float dst = Mathf.clamp(dst(target), 24f, range);
                        float ang = angleTo(target) + Mathf.range(5f);
                        float lifeScl = Mathf.clamp(dst / Math.max(1f, sporeBullet.speed * sporeBullet.lifetime), 0.14f, 1.05f);
                        sporeBullet.create(this, team, x, y, ang, 1f, lifeScl);
                        RFx.sporeCystLaunch.at(x, y, ang);
                        RSounds.splat.at(x, y, Mathf.random(0.85f, 1.15f), 0.65f);
                        consumeFuel(orePerShot);
                        charge = 0;
                        launchRecoil = 1f;
                    }
                }
            }
            super.updateBeat();
        }

        private Posc findSporeTarget() {
            Building enemyB = Units.findEnemyTile(team, x, y, range, Building::isValid);
            if (enemyB != null) return enemyB;
            Unit enemyU = Units.closestEnemy(team, x, y, range, u -> u.isValid() && u.isGrounded() && u.type.hittable);
            return enemyU;
        }

        @Override
        public void draw() {
            drawLivingCreep(size * 5.5f);
            float phase = Time.time + id * 19f;
            float frac = Mathf.clamp((float) charge / Math.max(1, chargeBeats));
            drawBeat(1f, 1f, 0.22f);
            Draw.rect(region, x, y);

            if (sacRegion != null && sacRegion.found()) {
                float swell = 0.72f + frac * 0.42f + Mathf.sin(phase, 10f, 0.04f + frac * 0.04f) - launchRecoil * 0.28f;
                drawBeat(swell, swell, 0.28f);
                Draw.rect(sacRegion, x, y, Mathf.sin(phase, 22f, 5f));
            }
            if (frac >= 0.75f) {
                Draw.color(Color.valueOf("92dd7e"), 0.25f + Mathf.absin(Time.time, 5f, 0.25f));
                Lines.stroke(1.2f);
                Lines.circle(x, y, 7f + frac * 4f);
            }
            Draw.reset();
        }

        @Override
        public byte version() {
            return 1;
        }

        @Override
        public void write(Writes write) {
            super.write(write);
            write.i(charge);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) charge = Math.max(0, read.i());
        }
    }
}
