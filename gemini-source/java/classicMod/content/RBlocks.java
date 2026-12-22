/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.graphics.Color
 *  mindustry.content.Fx
 *  mindustry.content.Items
 *  mindustry.content.Liquids
 *  mindustry.content.StatusEffects
 *  mindustry.content.UnitTypes
 *  mindustry.entities.abilities.LiquidExplodeAbility
 *  mindustry.entities.bullet.ArtilleryBulletType
 *  mindustry.entities.bullet.BasicBulletType
 *  mindustry.entities.bullet.ExplosionBulletType
 *  mindustry.graphics.Pal
 *  mindustry.type.Category
 *  mindustry.type.ItemStack
 *  mindustry.type.StatusEffect
 *  mindustry.type.Weapon
 *  mindustry.world.Block
 *  mindustry.world.meta.Attribute
 */
package classicMod.content;

import arc.graphics.Color;
import classicMod.content.RFx;
import classicMod.content.RSounds;
import classicMod.content.RUnitTypes;
import classicMod.library.ai.MissileTargetAI;
import classicMod.library.blocks.neoplasiaBlocks.CausticCarapace;
import classicMod.library.blocks.neoplasiaBlocks.CausticCord;
import classicMod.library.blocks.neoplasiaBlocks.CausticCrafter;
import classicMod.library.blocks.neoplasiaBlocks.CausticDrill;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.CausticMine;
import classicMod.library.blocks.neoplasiaBlocks.CausticSpawner;
import classicMod.library.blocks.neoplasiaBlocks.CausticSynapse;
import classicMod.library.blocks.neoplasiaBlocks.CausticTurret;
import classicMod.library.unitType.MissileSmokeUnitType;
import mindustry.content.Fx;
import mindustry.content.Items;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.content.UnitTypes;
import mindustry.entities.abilities.LiquidExplodeAbility;
import mindustry.entities.bullet.ArtilleryBulletType;
import mindustry.entities.bullet.BasicBulletType;
import mindustry.entities.bullet.ExplosionBulletType;
import mindustry.graphics.Pal;
import mindustry.type.Category;
import mindustry.type.ItemStack;
import mindustry.type.StatusEffect;
import mindustry.type.Weapon;
import mindustry.world.Block;
import mindustry.world.meta.Attribute;

public class RBlocks {
    public static Block cord;
    public static Block heart;
    public static Block neoplasiaDrill;
    public static Block oxideCrafter;
    public static Block synapseNode;
    public static Block carapaceWall;
    public static Block tole;
    public static Block bloom;
    public static Block mortarSac;
    public static Block pore;
    public static Block neoplasiaBomb;
    public static Block renaleSpawner;
    public static Block wormSpawner;
    public static Block muleSpawner;
    public static Block squidSpawner;
    public static Block walkySpawner;
    public static Block kalyxSpawner;
    public static Block hydroBomberSpawner;
    public static Block matteSpawner;
    public static Block leechSpawner;
    public static Block lancerSpawner;
    public static Block palliumSpawner;
    public static Block behemothSpawner;

    public void load() {
        cord = new CausticCord("cord"){
            {
                this.requirements(Category.distribution, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 45;
                this.size = 1;
            }
        };
        heart = new CausticHeart("neoplasm-cardius"){
            {
                this.requirements(Category.effect, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 2400;
                this.armor = 5.0f;
                this.attribute = Attribute.steam;
                this.minEfficiency = 8.9999f;
                this.ambientSound = RSounds.bioLoop;
                this.ambientSoundVolume = 0.06f;
                this.source = true;
                this.size = 3;
            }
        };
        neoplasiaDrill = new CausticDrill("drill"){
            {
                this.requirements(Category.production, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 200;
                this.size = 2;
            }
        };
        oxideCrafter = new CausticCrafter("neoplasm-oxide"){
            {
                this.requirements(Category.crafting, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 280;
                this.from = Items.beryllium;
                this.to = Items.oxide;
                this.craftEffect = RFx.sporeHatch;
                this.perBeat = 3;
                this.size = 3;
            }
        };
        synapseNode = new CausticSynapse("neoplasm-synapse"){
            {
                this.requirements(Category.effect, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 320;
                this.armor = 2.0f;
                this.healRange = 96.0f;
                this.buildingHealFraction = 0.06f;
                this.unitHealFraction = 0.1f;
                this.maxUnitHeal = 65.0f;
                this.healPerBeat = 3;
                this.relayHopDist = 6;
                this.size = 2;
            }
        };
        carapaceWall = new CausticCarapace("neoplasm-carapace"){
            {
                this.requirements(Category.defense, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 760;
                this.armor = 6.0f;
                this.ruptureDamage = 38.0f;
                this.ruptureRadius = 36.0f;
                this.size = 2;
            }
        };
        tole = new CausticTurret("neoplasm-tole"){
            {
                this.requirements(Category.turret, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 240;
                this.range = 100.0f;
                this.perBeat = 2;
                this.bulletCount = 3;
                this.bulletAnglePer = 24.0f;
                this.bulletType = new BasicBulletType(4.8f, 14.0f){
                    {
                        this.sprite = "bullet";
                        this.backSprite = "bullet";
                        this.homingPower = 0.14f;
                        this.homingDelay = 5.0f;
                        this.width = 7.0f;
                        this.height = 11.0f;
                        this.lifetime = 30.0f;
                        this.status = StatusEffects.corroded;
                        this.statusDuration = 90.0f;
                        this.backColor = this.trailColor = Pal.neoplasm1;
                        this.hitColor = this.trailColor;
                        this.frontColor = Color.white;
                        this.trailWidth = 1.4f;
                        this.trailLength = 5;
                        this.hitEffect = this.despawnEffect = Fx.hitBulletColor;
                    }
                };
                this.size = 2;
            }
        };
        bloom = new CausticTurret("neoplasm-bloom"){
            {
                this.requirements(Category.turret, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 480;
                this.armor = 2.0f;
                this.range = 155.0f;
                this.perBeat = 2;
                this.bulletCount = 5;
                this.bulletAnglePer = 18.0f;
                this.bulletType = new BasicBulletType(5.0f, 16.0f){
                    {
                        this.sprite = "bullet";
                        this.backSprite = "bullet";
                        this.homingPower = 0.16f;
                        this.homingDelay = 5.0f;
                        this.width = 8.0f;
                        this.height = 12.0f;
                        this.lifetime = 36.0f;
                        this.status = StatusEffects.corroded;
                        this.statusDuration = 120.0f;
                        this.puddleLiquid = Liquids.neoplasm;
                        this.puddles = 1;
                        this.puddleAmount = 6.0f;
                        this.puddleRange = 4.0f;
                        this.backColor = this.trailColor = Pal.neoplasm1;
                        this.hitColor = this.trailColor;
                        this.frontColor = Color.white;
                        this.trailWidth = 1.6f;
                        this.trailLength = 6;
                        this.hitEffect = this.despawnEffect = Fx.hitBulletColor;
                    }
                };
                this.size = 3;
            }
        };
        mortarSac = new CausticTurret("neoplasm-mortar"){
            {
                this.requirements(Category.turret, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 460;
                this.armor = 2.0f;
                this.range = 280.0f;
                this.perBeat = 4;
                this.bulletCount = 1;
                this.preferTurrets = true;
                this.bulletType = new ArtilleryBulletType(3.2f, 28.0f){
                    {
                        this.width = 12.0f;
                        this.height = 14.0f;
                        this.lifetime = 88.0f;
                        this.splashDamage = 48.0f;
                        this.splashDamageRadius = 32.0f;
                        this.buildingDamageMultiplier = 1.25f;
                        this.collidesAir = false;
                        this.collidesGround = true;
                        this.status = StatusEffects.corroded;
                        this.statusDuration = 150.0f;
                        this.frontColor = Color.valueOf((String)"8ead44");
                        this.trailColor = this.hitColor = Pal.neoplasm2;
                        this.backColor = this.hitColor;
                        this.puddleLiquid = Liquids.neoplasm;
                        this.puddles = 2;
                        this.puddleAmount = 12.0f;
                        this.puddleRange = 12.0f;
                        this.hitEffect = this.despawnEffect = RFx.mortarSplat;
                    }
                };
                this.size = 3;
            }
        };
        pore = new CausticTurret("neoplasm-pore"){
            {
                this.requirements(Category.turret, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 850;
                this.armor = 3.0f;
                this.range = 420.0f;
                this.bulletCount = 1;
                this.perBeat = 8;
                this.preferTurrets = true;
                this.bulletType = new BasicBulletType(0.0f, 1.0f){
                    {
                        this.shootEffect = RFx.missilePoreLaunch;
                        this.smokeEffect = Fx.neoplasiaSmoke;
                        this.ammoMultiplier = 1.0f;
                        this.spawnUnit = new MissileSmokeUnitType("pore-missile"){
                            {
                                this.outlineColor = Pal.neoplasmOutline;
                                this.immunities.addAll((Object[])new StatusEffect[]{StatusEffects.burning, StatusEffects.melting});
                                this.envDisabled = 0;
                                this.drawCell = false;
                                this.abilities.add((Object)new LiquidExplodeAbility(){
                                    {
                                        this.liquid = Liquids.neoplasm;
                                        this.amount = 30.0f;
                                    }
                                });
                                this.aiController = MissileTargetAI::new;
                                this.controller = u -> new MissileTargetAI();
                                this.homingDelay = 6.0f;
                                this.speed = 4.0f;
                                this.maxRange = 360.0f;
                                this.lifetime = 300.0f;
                                this.engineColor = this.trailColor = Pal.neoplasm1;
                                this.engineLayer = 110.0f;
                                this.engineSize = 0.0f;
                                this.engineOffset = 10.0f;
                                this.trailLength = 0;
                                this.smokeTrail = Fx.neoplasiaSmoke;
                                this.missileAccelTime = 50.0f;
                                this.lowAltitude = true;
                                this.loopSound = RSounds.missileTrail;
                                this.loopSoundVolume = 0.6f;
                                this.deathSound = RSounds.largeExplosion;
                                this.targetAir = true;
                                this.targetGround = true;
                                this.fogRadius = 6.0f;
                                this.health = 140.0f;
                                this.weapons.add((Object)new Weapon(){
                                    {
                                        this.shootCone = 360.0f;
                                        this.mirror = false;
                                        this.reload = 1.0f;
                                        deathExplosionEffect = Fx.massiveExplosion;
                                        this.shootOnDeath = true;
                                        this.shake = 8.0f;
                                        this.bullet = new ExplosionBulletType(320.0f, 44.0f){
                                            {
                                                this.hitColor = Pal.redLight;
                                                this.status = StatusEffects.corroded;
                                                this.statusDuration = 210.0f;
                                            }
                                        };
                                    }
                                });
                            }
                        };
                    }
                };
                this.size = 4;
            }
        };
        neoplasiaBomb = new CausticMine("Neoplasia-Bomb"){
            {
                this.requirements(Category.defense, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.health = 50;
                this.damage = 55.0f;
                this.explosionEffect = RFx.smokeColor;
                this.explosionColor = Liquids.arkycite.color;
            }
        };
        renaleSpawner = new CausticSpawner("renale-spawner"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.beryllium, 3}));
                this.health = 300;
                this.size = 3;
                this.spawn = UnitTypes.renale;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Liquids.arkycite.color;
                this.spawnTime = 420.0f;
            }
        };
        wormSpawner = new CausticSpawner("blob_spawner"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.beryllium, 2}));
                this.health = 180;
                this.size = 2;
                this.spawnCount = 1;
                this.spawn = RUnitTypes.worm;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Pal.neoplasm1;
                this.spawnTime = 360.0f;
            }
        };
        muleSpawner = new CausticSpawner("mule-spawner"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.graphite, 4}));
                this.health = 520;
                this.armor = 2.0f;
                this.size = 4;
                this.spawn = RUnitTypes.mule;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Liquids.arkycite.color;
                this.spawnTime = 540.0f;
            }
        };
        squidSpawner = new CausticSpawner("neoplasm-squid-spawner"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.graphite, 3}));
                this.health = 300;
                this.size = 3;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Color.valueOf((String)"8a54a6");
                this.spawn = RUnitTypes.squid;
                this.spawnTime = 450.0f;
            }
        };
        walkySpawner = new CausticSpawner("neoplasm-immitis-arc-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.beryllium, 3}));
                this.health = 280;
                this.size = 3;
                this.sclOffset = 0.15f;
                this.selfDestruct = true;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Liquids.arkycite.color;
                this.spawn = RUnitTypes.miserable;
                this.spawnTime = 300.0f;
            }
        };
        kalyxSpawner = new CausticSpawner("neoplasm-turret-placeholder1"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.graphite, 3, Items.oxide, 2}));
                this.health = 360;
                this.armor = 2.0f;
                this.size = 3;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Color.valueOf((String)"9c5cc9");
                this.spawn = RUnitTypes.kalyx;
                this.spawnTime = 540.0f;
            }
        };
        hydroBomberSpawner = new CausticSpawner("neoplasm-immitis-hydro-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.oxide, 2}));
                this.health = 280;
                this.size = 3;
                this.sclOffset = 0.165f;
                this.selfDestruct = true;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Liquids.hydrogen.color;
                this.spawn = RUnitTypes.hydroBomber;
                this.spawnTime = 360.0f;
            }
        };
        matteSpawner = new CausticSpawner("neoplasm-matte-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.graphite, 3}));
                this.health = 300;
                this.armor = 1.0f;
                this.size = 3;
                this.sclOffset = 0.14f;
                this.selfDestruct = true;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Pal.neoplasm2;
                this.spawn = RUnitTypes.matte;
                this.spawnTime = 420.0f;
            }
        };
        leechSpawner = new CausticSpawner("neoplasm-leech-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.beryllium, 3, Items.oxide, 1}));
                this.health = 320;
                this.armor = 1.0f;
                this.size = 3;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Color.valueOf((String)"8ead44");
                this.spawn = RUnitTypes.leech;
                this.spawnTime = 480.0f;
            }
        };
        lancerSpawner = new CausticSpawner("neoplasm-lancer-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.graphite, 3, Items.oxide, 1}));
                this.health = 340;
                this.armor = 2.0f;
                this.size = 3;
                this.sclOffset = 0.14f;
                this.selfDestruct = true;
                this.spawnEffect = RFx.sporeHatch;
                this.spawnColor = Color.valueOf((String)"c370c9");
                this.spawn = RUnitTypes.lancer;
                this.spawnTime = 510.0f;
            }
        };
        palliumSpawner = new CausticSpawner("neoplasm-agrili-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.oxide, 6, Items.tungsten, 5}));
                this.health = 820;
                this.armor = 3.0f;
                this.size = 4;
                this.sclOffset = 0.12f;
                this.selfDestruct = true;
                this.spawnEffect = RFx.adrenalPulse;
                this.spawnColor = Pal.neoplasm1;
                this.spawn = RUnitTypes.pallium;
                this.spawnTime = 960.0f;
            }
        };
        behemothSpawner = new CausticSpawner("neoplasm-behemoth-pod"){
            {
                this.requirements(Category.units, ItemStack.with((Object[])new Object[]{Items.beryllium, 1}));
                this.consumeItems(ItemStack.with((Object[])new Object[]{Items.graphite, 5, Items.tungsten, 5}));
                this.health = 860;
                this.armor = 4.0f;
                this.size = 4;
                this.sclOffset = 0.12f;
                this.selfDestruct = true;
                this.spawnEffect = RFx.adrenalPulse;
                this.spawnColor = Color.valueOf((String)"cd6240");
                this.spawn = RUnitTypes.behemoth;
                this.spawnTime = 960.0f;
            }
        };
    }
}

