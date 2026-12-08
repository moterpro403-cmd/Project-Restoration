package classicMod.content;

import arc.graphics.Color;
import classicMod.library.ai.MissileTargetAI;
import classicMod.library.blocks.neoplasiaBlocks.*;
import classicMod.library.unitType.MissileSmokeUnitType;
import mindustry.content.*;
import mindustry.entities.abilities.LiquidExplodeAbility;
import mindustry.entities.bullet.*;
import mindustry.graphics.*;
import mindustry.type.*;
import mindustry.world.Block;
import mindustry.world.meta.*;

import static mindustry.type.ItemStack.with;

/**
 * Pure standalone Neoplasm structure registry (16 biological organs using 100% native sprites).
 */
public class RBlocks {
    public static Block
            cord,
            heart,
            neoplasiaDrill,
            oxideCrafter,
            tole,
            bloom,
            pore,
            neoplasiaBomb,
            renaleSpawner,
            wormSpawner,
            muleSpawner,
            squidSpawner,
            walkySpawner,
            kalyxSpawner,
            hydroBomberSpawner,
            matteSpawner,
            palliumSpawner;

    public void load() {
        cord = new CausticCord("cord") {{
            requirements(Category.distribution, with(Items.beryllium, 1));
            health = 55;
            size = 1;
        }};

        heart = new CausticHeart("neoplasm-cardius") {{
            requirements(Category.effect, with(Items.beryllium, 1));
            health = 1600;
            armor = 3f;
            attribute = Attribute.steam;
            minEfficiency = 9f - 0.0001f;
            ambientSound = RSounds.bioLoop;
            ambientSoundVolume = 0.06f;
            source = true;
            size = 3;
        }};

        neoplasiaDrill = new CausticDrill("drill") {{
            requirements(Category.production, with(Items.beryllium, 1));
            health = 240;
            size = 2;
        }};

        oxideCrafter = new CausticCrafter("neoplasm-oxide") {{
            requirements(Category.crafting, with(Items.beryllium, 1));
            health = 320;
            from = Items.beryllium;
            to = Items.oxide;
            craftEffect = RFx.sporeHatch;
            perBeat = 2;
            size = 3;
        }};

        tole = new CausticTurret("neoplasm-tole") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 300;
            range = 105f;
            perBeat = 1;
            bulletCount = 5;
            bulletAnglePer = 28f;
            bulletType = new BasicBulletType(5.2f, 18f) {{
                backSprite = sprite = "bullet";
                homingPower = 0.2f;
                homingDelay = 4f;
                width = 7f;
                height = 12f;
                lifetime = 32f;
                status = StatusEffects.corroded;
                statusDuration = 120f;
                hitColor = backColor = trailColor = Pal.neoplasm1;
                frontColor = Color.white;
                trailWidth = 1.5f;
                trailLength = 5;
                hitEffect = despawnEffect = Fx.hitBulletColor;
            }};
            size = 2;
        }};

        bloom = new CausticTurret("neoplasm-bloom") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 620;
            armor = 2f;
            range = 165f;
            perBeat = 1;
            bulletCount = 7;
            bulletAnglePer = 16f;
            bulletType = new BasicBulletType(5.5f, 22f) {{
                backSprite = sprite = "bullet";
                homingPower = 0.22f;
                homingDelay = 4f;
                width = 8f;
                height = 13f;
                lifetime = 38f;
                status = StatusEffects.corroded;
                statusDuration = 180f;
                puddleLiquid = Liquids.neoplasm;
                puddles = 1;
                puddleAmount = 8f;
                puddleRange = 4f;
                hitColor = backColor = trailColor = Pal.neoplasm1;
                frontColor = Color.white;
                trailWidth = 1.8f;
                trailLength = 6;
                hitEffect = despawnEffect = Fx.hitBulletColor;
            }};
            size = 3;
        }};

        pore = new CausticTurret("neoplasm-pore") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 1100;
            armor = 4f;
            range = 640f;
            bulletCount = 1;
            perBeat = 4;
            preferTurrets = true;
            bulletType = new BasicBulletType(0f, 1) {{
                shootEffect = RFx.missilePoreLaunch;
                smokeEffect = Fx.neoplasiaSmoke;
                ammoMultiplier = 1f;

                spawnUnit = new MissileSmokeUnitType("pore-missile") {{
                    outlineColor = Pal.neoplasmOutline;
                    immunities.addAll(StatusEffects.burning, StatusEffects.melting);
                    envDisabled = 0;
                    drawCell = false;
                    abilities.add(new LiquidExplodeAbility() {{
                        liquid = Liquids.neoplasm;
                        amount = 45f;
                    }});
                    aiController = MissileTargetAI::new;
                    controller = u -> new MissileTargetAI();
                    homingDelay = 4f;
                    speed = 4.8f;
                    maxRange = 460f;
                    lifetime = 60f * 5.5f;
                    engineColor = trailColor = Pal.neoplasm1;
                    engineLayer = Layer.effect;
                    engineSize = 0f;
                    engineOffset = 10f;
                    trailLength = 0;

                    smokeTrail = Fx.neoplasiaSmoke;
                    missileAccelTime = 45f;
                    lowAltitude = true;
                    loopSound = RSounds.missileTrail;
                    loopSoundVolume = 0.6f;
                    deathSound = RSounds.largeExplosion;
                    targetAir = true;
                    targetGround = true;
                    fogRadius = 6f;
                    health = 240f;

                    weapons.add(new Weapon() {{
                        shootCone = 360f;
                        mirror = false;
                        reload = 1f;
                        deathExplosionEffect = Fx.massiveExplosion;
                        shootOnDeath = true;
                        shake = 10f;
                        bullet = new ExplosionBulletType(650f, 60f) {{
                            hitColor = Pal.redLight;
                            status = StatusEffects.corroded;
                            statusDuration = 300f;
                        }};
                    }});
                }};
            }};
            size = 4;
        }};

        neoplasiaBomb = new CausticMine("Neoplasia-Bomb") {{
            requirements(Category.defense, with(Items.beryllium, 1));
            health = 65;
            damage = 65f;
            explosionEffect = RFx.smokeColor;
            explosionColor = Liquids.arkycite.color;
        }};

        renaleSpawner = new CausticSpawner("renale-spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 1));
            health = 360;
            size = 3;
            spawn = UnitTypes.renale;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.arkycite.color;
            spawnTime = 135f;
        }};

        wormSpawner = new CausticSpawner("blob_spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 1));
            health = 220;
            size = 2;
            spawnCount = 1;
            spawn = RUnitTypes.worm;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Pal.neoplasm1;
            spawnTime = 130f;
        }};

        muleSpawner = new CausticSpawner("mule-spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 1));
            health = 640;
            armor = 2f;
            size = 4;
            spawn = RUnitTypes.mule;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.arkycite.color;
            spawnTime = 155f;
        }};

        squidSpawner = new CausticSpawner("neoplasm-squid-spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 1));
            health = 360;
            size = 3;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Color.valueOf("8a54a6");
            spawn = RUnitTypes.squid;
            spawnTime = 130f;
        }};

        walkySpawner = new CausticSpawner("neoplasm-immitis-arc-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 1));
            health = 340;
            size = 3;
            sclOffset = 0.15f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.arkycite.color;
            spawn = RUnitTypes.miserable;
            spawnTime = 95f;
        }};

        kalyxSpawner = new CausticSpawner("neoplasm-turret-placeholder1") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 1, Items.oxide, 1));
            health = 420;
            armor = 2f;
            size = 3;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Color.valueOf("9c5cc9");
            spawn = RUnitTypes.kalyx;
            spawnTime = 165f;
        }};

        hydroBomberSpawner = new CausticSpawner("neoplasm-immitis-hydro-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.oxide, 1));
            health = 340;
            size = 3;
            sclOffset = 0.165f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.hydrogen.color;
            spawn = RUnitTypes.hydroBomber;
            spawnTime = 110f;
        }};

        matteSpawner = new CausticSpawner("neoplasm-matte-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 1));
            health = 360;
            armor = 1f;
            size = 3;
            sclOffset = 0.14f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Pal.neoplasm2;
            spawn = RUnitTypes.matte;
            spawnTime = 120f;
        }};

        palliumSpawner = new CausticSpawner("neoplasm-agrili-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.oxide, 2, Items.tungsten, 1));
            health = 950;
            armor = 4f;
            size = 4;
            sclOffset = 0.12f;
            selfDestruct = true;
            spawnEffect = RFx.adrenalPulse;
            spawnColor = Pal.neoplasm1;
            spawn = RUnitTypes.pallium;
            spawnTime = 240f;
        }};
    }
}
