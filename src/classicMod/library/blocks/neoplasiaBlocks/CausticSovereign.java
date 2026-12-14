package classicMod.library.blocks.neoplasiaBlocks;

import arc.Core;
import arc.graphics.Color;
import arc.graphics.g2d.*;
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
import mindustry.world.Tile;

/**
 * Stage 4 Apex Boss Centerpiece — Hive Sovereign (5x5, strictly max 1 per colony).
 * Extends CausticHeart (inherits Hivemind Directives, Mutation Picker, and Master Heartbeat)
 * while adding a telegraphed Dual Spore Mortar Barrage, gentle vascular mend aura, and
 * a dramatic colony-wide Vascular Shock collapse when slain!
 */
public class CausticSovereign extends CausticHeart {
    public TextureRegion crownRegion, coreRegion;
    public float barrageRange = 260f;
    public int barrageBeats = 5;
    public float auraRange = 128f;
    public ArtilleryBulletType sovereignMortar;

    public CausticSovereign(String name) {
        super(name);
        size = 5;
        health = 4200;
        armor = 8f;
        source = true;

        sovereignMortar = new ArtilleryBulletType(3.4f, 58f) {{
            width = 14f;
            height = 14f;
            lifetime = 80f;
            splashDamage = 58f;
            splashDamageRadius = 38f;
            scaleLife = true;
            collides = false;
            collidesTiles = false;
            status = StatusEffects.corroded;
            statusDuration = 240f;
            frontColor = Color.valueOf("fbc0ff");
            backColor = Color.valueOf("c370c9");
            trailColor = Pal.neoplasm1;
            trailEffect = Fx.neoplasiaSmoke;
            trailChance = 0.35f;
            hitEffect = despawnEffect = RFx.mortarSplat;
            puddleLiquid = Liquids.neoplasm;
            puddles = 4;
            puddleAmount = 16f;
            puddleRange = 14f;
        }};
    }

    @Override
    public void load() {
        super.load();
        crownRegion = Core.atlas.find(name + "-crown");
        coreRegion = Core.atlas.find(name + "-core");
    }

    @Override
    protected TextureRegion[] icons() {
        if (Core.atlas.find(name + "-crown").found() && Core.atlas.find(name + "-core").found()) {
            return new TextureRegion[]{Core.atlas.find(name), Core.atlas.find(name + "-crown"), Core.atlas.find(name + "-core")};
        }
        return super.icons();
    }

    /** Hive Sovereign can mature on any clear 5x5 ground (does not require a 3x3 steam vent). */
    @Override
    public boolean canPlaceOn(Tile tile, Team team, int rotation) {
        if (tile == null) return false;
        var st = NeoplasmColonyManager.get(team);
        if (st != null && st.sovereigns >= 1 && !Vars.state.rules.editor) {
            return false;
        }
        return true;
    }

    public class SovereignBuilding extends HeartBuilding {
        public int barrageCharge = 0;
        public float recoilAnim = 0f;
        public int auraBeat = 0;

        @Override
        public void update() {
            super.update();
            if (recoilAnim > 0f) {
                recoilAnim = Math.max(0f, recoilAnim - delta() / 24f);
            }
        }

        @Override
        public void updateBeat() {
            super.updateBeat();
            if (Vars.net.client()) return;

            // Gentle vascular repair pulse for surrounding colony guardians
            auraBeat++;
            if (auraBeat >= 4) {
                auraBeat = 0;
                float r2 = auraRange * auraRange;
                Groups.unit.each(u -> {
                    if (u != null && u.isValid() && u.team == team && u.damaged() && u.dst2(x, y) <= r2) {
                        u.heal(Math.min(55f, u.maxHealth * 0.08f));
                    }
                });
            }

            // Telegraphed Dual Spore Mortar Barrage
            Posc target = findBarrageTarget();
            if (target != null) {
                barrageCharge++;
                int req = NeoplasmColonyManager.isAdrenalActive(team) ? Math.max(3, barrageBeats - 1) : barrageBeats;
                if (barrageCharge >= req) {
                    barrageCharge = 0;
                    recoilAnim = 1f;
                    float dst = Mathf.clamp(dst(target), 36f, barrageRange);
                    float baseAng = angleTo(target);
                    float lifeScl = Mathf.clamp(dst / Math.max(1f, sovereignMortar.speed * sovereignMortar.lifetime), 0.16f, 1.05f);
                    for (int s = -1; s <= 1; s += 2) {
                        float ang = baseAng + s * 6f;
                        sovereignMortar.create(this, team, x + Mathf.range(6f), y + Mathf.range(6f), ang, 1f, lifeScl);
                    }
                    RFx.sporeCystLaunch.at(x, y, baseAng);
                    RSounds.splat.at(x, y, 0.72f, 0.85f);
                }
            } else if (barrageCharge > 0) {
                barrageCharge--;
            }
        }

        private Posc findBarrageTarget() {
            Unit enemyU = Units.closestEnemy(team, x, y, barrageRange, u -> u.isValid() && u.type.hittable);
            if (enemyU != null) return enemyU;
            return Units.findEnemyTile(team, x, y, barrageRange, Building::isValid);
        }

        @Override
        public void death() {
            if (!deathImminent() && !Vars.net.client()) {
                // Decisive Boss Collapse: heavy corrosive shockwave + 12s colony-wide Vascular Shock debuff!
                float rad = 96f;
                float r2 = rad * rad;
                Groups.unit.each(u -> {
                    if (u != null && u.isValid() && u.team != team && u.dst2(x, y) <= r2) {
                        u.damage(65f);
                        u.apply(StatusEffects.corroded, 300f);
                    }
                });
                for (int i = 0; i < 14; i++) {
                    Tile pt = Vars.world.tileWorld(x + Mathf.range(42f), y + Mathf.range(42f));
                    if (pt != null) Puddles.deposit(pt, Liquids.neoplasm, 22f);
                }
                NeoplasmColonyManager.onSovereignCollapse(team, x, y);
            }
            // Skip duplicate CausticHeart Stage 3 death-throe by invoking NeoplasmBuilding death via flag-safe super check
            Tile deadTile = this.tile;
            Fx.neoplasiaSmoke.at(this.x, this.y);
            if (deadTile != null) arc.Events.fire(new mindustry.game.EventType.BlockDestroyEvent(deadTile));
            destroySound.at(this);
            if (deadTile != null && deadTile != Vars.emptyTile) deadTile.remove();
            this.remove();
            this.afterDestroyed();
        }

        @Override
        public void draw() {
            drawLivingCreep(size * 6.5f);
            float phase = Time.time + id * 11f;
            float pulse = Mathf.clamp(beat - 1f);
            boolean adrenal = NeoplasmColonyManager.isAdrenalActive(team);
            float chargeFrac = Mathf.clamp((float) barrageCharge / Math.max(1, barrageBeats));

            // Telegraph warning ring when Sovereign is about to fire its Dual Mortar Barrage!
            if (chargeFrac >= 0.55f) {
                Lines.stroke(1.6f + chargeFrac * 1.4f);
                Draw.color(Color.valueOf("fbc0ff"), 0.25f + chargeFrac * 0.45f);
                Lines.circle(x, y, 24f + (1f - chargeFrac) * 14f);
            }

            // Outer heartbeat aura
            Lines.stroke(adrenal ? 2.2f : 1.4f);
            Draw.color(adrenal ? Pal.redLight : Pal.neoplasm1, 0.28f + pulse * 0.30f);
            Lines.circle(x, y, 26f + pulse * 8f);
            Draw.reset();

            // Layer 1: Monumental 5x5 coral cathedral base
            drawBeat(1f, 1f, 0.18f);
            Draw.rect(region, x, y);

            // Layer 2: Breathing chitin crown & dorsal mortar pods
            if (crownRegion != null && crownRegion.found()) {
                float crownScl = 1f + chargeFrac * 0.08f + Mathf.sin(phase, 18f, 0.03f) - recoilAnim * 0.09f;
                drawBeat(crownScl, crownScl, 0.22f);
                Draw.rect(crownRegion, x, y, Mathf.sin(phase, 36f, 3.5f));
            }

            // Layer 3: Pulsing Overmind lavender-green brain core
            if (coreRegion != null && coreRegion.found()) {
                float coreScl = 0.94f + pulse * 0.22f + Mathf.sin(phase, 11f, 0.05f);
                drawBeat(coreScl, coreScl, 0.28f);
                Draw.rect(coreRegion, x, y, -Mathf.sin(phase, 26f, 5f));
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
            write.i(barrageCharge);
        }

        @Override
        public void read(Reads read, byte revision) {
            super.read(read, revision);
            if (revision >= 1) barrageCharge = Math.max(0, read.i());
        }
    }
}
