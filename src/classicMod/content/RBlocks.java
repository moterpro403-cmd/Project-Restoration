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
 * Pure standalone Neoplasm structure registry (23 biological organs using 100% native sprites).
 */
public class RBlocks {
    public static Block
            cord,
            heart,
            neoplasiaDrill,
            oxideCrafter,
            synapseNode,
            carapaceWall,
            sporeCyst,
            digestiveMaw,
            sovereign,
            tole,
            bloom,
            mortarSac,
            pore,
            neoplasiaBomb,
            renaleSpawner,
            wormSpawner,
            miteSpawner,
            muleSpawner,
            squidSpawner,
            walkySpawner,
            kalyxSpawner,
            hydroBomberSpawner,
            matteSpawner,
            leechSpawner,
            lancerSpawner,
            weaverSpawner,
            palliumSpawner,
            behemothSpawner;

    public void load() {
        cord = new CausticCord("cord") {{
            requirements(Category.distribution, with(Items.beryllium, 1));
            health = 45;
            size = 1;
        }};

        heart = new CausticHeart("neoplasm-cardius") {{
            requirements(Category.effect, with(Items.beryllium, 1));
            health = 1400;
            armor = 2f;
            attribute = Attribute.steam;
            minEfficiency = 9f - 0.0001f;
            ambientSound = RSounds.bioLoop;
            ambientSoundVolume = 0.06f;
            source = true;
            size = 3;
        }};

        neoplasiaDrill = new CausticDrill("drill") {{
            requirements(Category.production, with(Items.beryllium, 1));
            health = 200;
            size = 2;
        }};

        oxideCrafter = new CausticCrafter("neoplasm-oxide") {{
            requirements(Category.crafting, with(Items.beryllium, 1));
            health = 280;
            from = Items.beryllium;
            to = Items.oxide;
            craftEffect = RFx.sporeHatch;
            perBeat = 3;
            size = 3;
        }};

        synapseNode = new CausticSynapse("neoplasm-synapse") {{
            requirements(Category.effect, with(Items.beryllium, 1));
            health = 320;
            armor = 2f;
            healRange = 96f;
            buildingHealFraction = 0.06f;
            unitHealFraction = 0.10f;
            maxUnitHeal = 65f;
            healPerBeat = 3;
            relayHopDist = 6;
            size = 2;
        }};

        carapaceWall = new CausticCarapace("neoplasm-carapace") {{
            requirements(Category.defense, with(Items.beryllium, 1));
            health = 760;
            armor = 6f;
            ruptureDamage = 38f;
            ruptureRadius = 36f;
            size = 2;
        }};

        sporeCyst = new CausticCyst("neoplasm-cyst") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 280;
            armor = 2f;
            range = 220f;
            chargeBeats = 6;
            orePerShot = 2;
            size = 2;
        }};

        digestiveMaw = new CausticMaw("neoplasm-maw") {{
            requirements(Category.defense, with(Items.beryllium, 1));
            health = 380;
            armor = 3f;
            digestRange = 40f;
            reclaimRange = 96f;
            digestDamage = 14f;
            reclaimCooldownTicks = 90f;
            size = 2;
        }};

        sovereign = new CausticSovereign("neoplasm-sovereign") {{
            requirements(Category.effect, with(Items.beryllium, 1));
            health = 4200;
            armor = 8f;
            barrageRange = 260f;
            barrageBeats = 5;
            auraRange = 128f;
            ambientSound = RSounds.bioLoop;
            ambientSoundVolume = 0.10f;
            source = true;
            size = 5;
        }};

        tole = new CausticTurret("neoplasm-tole") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 240;
            range = 100f;
            perBeat = 2;
            bulletCount = 3;
            bulletAnglePer = 24f;
            bulletType = new BasicBulletType(4.8f, 14f) {{
                backSprite = sprite = "bullet";
                homingPower = 0.14f;
                homingDelay = 5f;
                width = 7f;
                height = 11f;
                lifetime = 30f;
                status = StatusEffects.corroded;
                statusDuration = 90f;
                hitColor = backColor = trailColor = Pal.neoplasm1;
                frontColor = Color.white;
                trailWidth = 1.4f;
                trailLength = 5;
                hitEffect = despawnEffect = Fx.hitBulletColor;
            }};
            size = 2;
        }};

        bloom = new CausticTurret("neoplasm-bloom") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 480;
            armor = 2f;
            range = 155f;
            perBeat = 2;
            bulletCount = 5;
            bulletAnglePer = 18f;
            bulletType = new BasicBulletType(5.0f, 16f) {{
                backSprite = sprite = "bullet";
                homingPower = 0.16f;
                homingDelay = 5f;
                width = 8f;
                height = 12f;
                lifetime = 36f;
                status = StatusEffects.corroded;
                statusDuration = 120f;
                puddleLiquid = Liquids.neoplasm;
                puddles = 1;
                puddleAmount = 6f;
                puddleRange = 4f;
                hitColor = backColor = trailColor = Pal.neoplasm1;
                frontColor = Color.white;
                trailWidth = 1.6f;
                trailLength = 6;
                hitEffect = despawnEffect = Fx.hitBulletColor;
            }};
            size = 3;
        }};

        mortarSac = new CausticTurret("neoplasm-mortar") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 460;
            armor = 2f;
            range = 280f;
            perBeat = 4;
            bulletCount = 1;
            preferTurrets = true;
            bulletType = new ArtilleryBulletType(3.2f, 28f) {{
                width = 12f;
                height = 14f;
                lifetime = 88f;
                splashDamage = 48f;
                splashDamageRadius = 32f;
                buildingDamageMultiplier = 1.25f;
                collidesAir = false;
                collidesGround = true;
                status = StatusEffects.corroded;
                statusDuration = 150f;
                frontColor = Color.valueOf("8ead44");
                backColor = trailColor = hitColor = Pal.neoplasm2;
                puddleLiquid = Liquids.neoplasm;
                puddles = 2;
                puddleAmount = 12f;
                puddleRange = 12f;
                hitEffect = despawnEffect = RFx.mortarSplat;
            }};
            size = 3;
        }};

        pore = new CausticTurret("neoplasm-pore") {{
            requirements(Category.turret, with(Items.beryllium, 1));
            health = 850;
            armor = 3f;
            range = 420f;
            bulletCount = 1;
            perBeat = 8;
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
                        amount = 30f;
                    }});
                    aiController = MissileTargetAI::new;
                    controller = u -> new MissileTargetAI();
                    homingDelay = 6f;
                    speed = 4.0f;
                    maxRange = 360f;
                    lifetime = 60f * 5.0f;
                    engineColor = trailColor = Pal.neoplasm1;
                    engineLayer = Layer.effect;
                    engineSize = 0f;
                    engineOffset = 10f;
                    trailLength = 0;

                    smokeTrail = Fx.neoplasiaSmoke;
                    missileAccelTime = 50f;
                    lowAltitude = true;
                    loopSound = RSounds.missileTrail;
                    loopSoundVolume = 0.6f;
                    deathSound = RSounds.largeExplosion;
                    targetAir = true;
                    targetGround = true;
                    fogRadius = 6f;
                    health = 140f;

                    weapons.add(new Weapon() {{
                        shootCone = 360f;
                        mirror = false;
                        reload = 1f;
                        deathExplosionEffect = Fx.massiveExplosion;
                        shootOnDeath = true;
                        shake = 8f;
                        bullet = new ExplosionBulletType(320f, 44f) {{
                            hitColor = Pal.redLight;
                            status = StatusEffects.corroded;
                            statusDuration = 210f;
                        }};
                    }});
                }};
            }};
            size = 4;
        }};

        neoplasiaBomb = new CausticMine("Neoplasia-Bomb") {{
            requirements(Category.defense, with(Items.beryllium, 1));
            health = 50;
            damage = 55f;
            explosionEffect = RFx.smokeColor;
            explosionColor = Liquids.arkycite.color;
        }};

        renaleSpawner = new CausticSpawner("renale-spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 3));
            health = 300;
            size = 3;
            spawn = UnitTypes.renale;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.arkycite.color;
            spawnTime = 420f;
        }};

        wormSpawner = new CausticSpawner("blob_spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 2));
            health = 180;
            size = 2;
            spawnCount = 1;
            spawn = RUnitTypes.worm;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Pal.neoplasm1;
            spawnTime = 360f;
        }};

        muleSpawner = new CausticSpawner("mule-spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 4));
            health = 520;
            armor = 2f;
            size = 4;
            spawn = RUnitTypes.mule;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.arkycite.color;
            spawnTime = 540f;
        }};

        squidSpawner = new CausticSpawner("neoplasm-squid-spawner") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 3));
            health = 300;
            size = 3;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Color.valueOf("8a54a6");
            spawn = RUnitTypes.squid;
            spawnTime = 450f;
        }};

        walkySpawner = new CausticSpawner("neoplasm-immitis-arc-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 3));
            health = 280;
            size = 3;
            sclOffset = 0.15f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.arkycite.color;
            spawn = RUnitTypes.miserable;
            spawnTime = 300f;
        }};

        kalyxSpawner = new CausticSpawner("neoplasm-turret-placeholder1") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 3, Items.oxide, 2));
            health = 360;
            armor = 2f;
            size = 3;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Color.valueOf("9c5cc9");
            spawn = RUnitTypes.kalyx;
            spawnTime = 540f;
        }};

        hydroBomberSpawner = new CausticSpawner("neoplasm-immitis-hydro-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.oxide, 2));
            health = 280;
            size = 3;
            sclOffset = 0.165f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Liquids.hydrogen.color;
            spawn = RUnitTypes.hydroBomber;
            spawnTime = 360f;
        }};

        matteSpawner = new CausticSpawner("neoplasm-matte-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 3));
            health = 300;
            armor = 1f;
            size = 3;
            sclOffset = 0.14f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Pal.neoplasm2;
            spawn = RUnitTypes.matte;
            spawnTime = 420f;
        }};

        leechSpawner = new CausticSpawner("neoplasm-leech-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 3, Items.oxide, 1));
            health = 320;
            armor = 1f;
            size = 3;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Color.valueOf("8ead44");
            spawn = RUnitTypes.leech;
            spawnTime = 480f;
        }};

        lancerSpawner = new CausticSpawner("neoplasm-lancer-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 3, Items.oxide, 1));
            health = 340;
            armor = 2f;
            size = 3;
            sclOffset = 0.14f;
            selfDestruct = true;
            spawnEffect = RFx.sporeHatch;
            spawnColor = Color.valueOf("c370c9");
            spawn = RUnitTypes.lancer;
            spawnTime = 510f;
        }};

        palliumSpawner = new CausticSpawner("neoplasm-agrili-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.oxide, 6, Items.tungsten, 5));
            health = 820;
            armor = 3f;
            size = 4;
            sclOffset = 0.12f;
            selfDestruct = true;
            spawnEffect = RFx.adrenalPulse;
            spawnColor = Pal.neoplasm1;
            spawn = RUnitTypes.pallium;
            spawnTime = 960f;
        }};

        behemothSpawner = new CausticSpawner("neoplasm-behemoth-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 5, Items.tungsten, 5));
            health = 860;
            armor = 4f;
            size = 4;
            sclOffset = 0.12f;
            selfDestruct = true;
            spawnEffect = RFx.adrenalPulse;
            spawnColor = Color.valueOf("cd6240");
            spawn = RUnitTypes.behemoth;
            spawnTime = 960f;
        }};

        miteSpawner = new CausticSpawner("neoplasm-mite-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.beryllium, 2));
            health = 180;
            size = 2;
            sclOffset = 0.14f;
            spawnEffect = RFx.blightBurst;
            spawnColor = Color.valueOf("92dd7e");
            spawn = RUnitTypes.mite;
            spawnTime = 240f;
        }};

        weaverSpawner = new CausticSpawner("neoplasm-weaver-pod") {{
            requirements(Category.units, with(Items.beryllium, 1));
            consumeItems(with(Items.graphite, 2, Items.oxide, 2));
            health = 350;
            armor = 2f;
            size = 3;
            sclOffset = 0.14f;
            selfDestruct = true;
            spawnEffect = RFx.weaverMend;
            spawnColor = Color.valueOf("c370c9");
            spawn = RUnitTypes.weaver;
            spawnTime = 520f;
        }};
    }
}
