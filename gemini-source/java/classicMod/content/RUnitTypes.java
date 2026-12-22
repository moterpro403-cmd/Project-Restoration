/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.graphics.Color
 *  arc.math.Mathf
 *  mindustry.Vars
 *  mindustry.ai.types.CommandAI
 *  mindustry.content.Fx
 *  mindustry.content.Liquids
 *  mindustry.content.StatusEffects
 *  mindustry.entities.abilities.LiquidExplodeAbility
 *  mindustry.entities.abilities.RegenAbility
 *  mindustry.entities.abilities.RepairFieldAbility
 *  mindustry.entities.bullet.ArtilleryBulletType
 *  mindustry.entities.bullet.BasicBulletType
 *  mindustry.entities.bullet.BombBulletType
 *  mindustry.entities.bullet.LaserBulletType
 *  mindustry.entities.bullet.MissileBulletType
 *  mindustry.entities.bullet.SapBulletType
 *  mindustry.entities.part.DrawPart
 *  mindustry.entities.part.DrawPart$PartMove
 *  mindustry.entities.part.DrawPart$PartProgress
 *  mindustry.entities.part.RegionPart
 *  mindustry.entities.pattern.ShootPattern
 *  mindustry.gen.CrawlUnit
 *  mindustry.gen.LegsUnit
 *  mindustry.gen.PayloadUnit
 *  mindustry.gen.Sounds
 *  mindustry.gen.Unit
 *  mindustry.gen.UnitEntity
 *  mindustry.graphics.Pal
 *  mindustry.type.UnitType
 *  mindustry.type.Weapon
 *  mindustry.type.unit.NeoplasmUnitType
 */
package classicMod.content;

import arc.graphics.Color;
import arc.math.Mathf;
import classicMod.content.RFx;
import classicMod.content.RSounds;
import classicMod.library.ai.HelperBlobAI;
import classicMod.library.ai.NeoplasmFlyingAI;
import classicMod.library.ai.NeoplasmHugAI;
import classicMod.library.ai.SteamHugAI;
import classicMod.library.ai.SuicideBomberAI;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import classicMod.library.unitType.BomberUnitType;
import classicMod.library.unitType.OrnitopterUnitType;
import classicMod.library.unitType.WingBlade;
import mindustry.Vars;
import mindustry.ai.types.CommandAI;
import mindustry.content.Fx;
import mindustry.content.Liquids;
import mindustry.content.StatusEffects;
import mindustry.entities.abilities.LiquidExplodeAbility;
import mindustry.entities.abilities.RegenAbility;
import mindustry.entities.abilities.RepairFieldAbility;
import mindustry.entities.bullet.ArtilleryBulletType;
import mindustry.entities.bullet.BasicBulletType;
import mindustry.entities.bullet.BombBulletType;
import mindustry.entities.bullet.LaserBulletType;
import mindustry.entities.bullet.MissileBulletType;
import mindustry.entities.bullet.SapBulletType;
import mindustry.entities.part.DrawPart;
import mindustry.entities.part.RegionPart;
import mindustry.entities.pattern.ShootPattern;
import mindustry.gen.CrawlUnit;
import mindustry.gen.LegsUnit;
import mindustry.gen.PayloadUnit;
import mindustry.gen.Sounds;
import mindustry.gen.Unit;
import mindustry.gen.UnitEntity;
import mindustry.graphics.Pal;
import mindustry.type.UnitType;
import mindustry.type.Weapon;
import mindustry.type.unit.NeoplasmUnitType;

public class RUnitTypes {
    public static UnitType blob;
    public static UnitType matte;
    public static UnitType worm;
    public static UnitType mule;
    public static UnitType miserable;
    public static UnitType squid;
    public static UnitType kalyx;
    public static UnitType hydroBomber;
    public static UnitType pallium;
    public static UnitType leech;
    public static UnitType lancer;
    public static UnitType behemoth;

    public static boolean useColonyAI(Unit u) {
        if (u == null || u.team == null) {
            return true;
        }
        return u.team.isAI() || Vars.state != null && u.team != Vars.state.rules.defaultTeam || NeoplasmColonyManager.isNeoplasmTeam(u.team);
    }

    public static boolean useFerroAI(Unit u) {
        if (u == null || u.team == null) {
            return true;
        }
        return RUnitTypes.useColonyAI(u) || NeoplasmColonyManager.isFerroTeam(u.team);
    }

    public static void load() {
        pallium = new NeoplasmUnitType("pallium"){
            {
                this.flying = true;
                this.lowAltitude = true;
                this.constructor = UnitEntity::create;
                this.aiController = NeoplasmFlyingAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmFlyingAI() : new CommandAI();
                this.health = 5200.0f;
                this.armor = 9.0f;
                this.hitSize = 36.0f;
                this.accel = 0.08f;
                this.speed = 0.88f;
                this.drag = 0.05f;
                this.rotateSpeed = 1.4f;
                this.range = 285.0f;
                this.engineSize = 0.0f;
                this.abilities.add((Object)new RegenAbility(){
                    {
                        this.percentAmount = 0.007142857f;
                    }
                }, (Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 100.0f;
                        this.radAmountScale = 8.0f;
                    }
                });
                this.weapons.add((Object)new Weapon("restored-mind-pallium-head"){
                    {
                        super(arg0);
                        this.x = -2.0f;
                        this.y = 39.0f;
                        this.reload = 36.0f;
                        this.rotateSpeed = 1.8f;
                        this.rotationLimit = 75.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.lasershoot;
                        this.inaccuracy = 4.0f;
                        this.top = false;
                        this.mirror = false;
                        this.rotate = true;
                        this.recoil = 0.0f;
                        this.bullet = new LaserBulletType(48.0f){
                            {
                                super(arg0);
                                this.width = 14.0f;
                                this.length = 290.0f;
                                this.lifetime = 24.0f;
                                this.buildingDamageMultiplier = 1.2f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 180.0f;
                                this.hitColor = this.trailColor = Pal.neoplasm2;
                                this.colors = new Color[]{Pal.neoplasm2, Pal.neoplasmMid, Pal.neoplasm1};
                                this.hitEffect = this.despawnEffect = Fx.hitBulletColor;
                            }
                        };
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 18.0f;
                        this.y = 8.0f;
                        this.mirror = true;
                        this.alternate = true;
                        this.reload = 64.0f;
                        this.inaccuracy = 8.0f;
                        this.shootSound = RSounds.pewc;
                        this.bullet = new BasicBulletType(4.4f, 24.0f){
                            {
                                super(arg0, arg1);
                                this.width = 10.0f;
                                this.height = 13.0f;
                                this.lifetime = 60.0f;
                                this.splashDamage = 18.0f;
                                this.splashDamageRadius = 20.0f;
                                this.homingPower = 0.1f;
                                this.homingDelay = 6.0f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 150.0f;
                                this.frontColor = Pal.neoplasm1;
                                this.trailColor = this.hitColor = Pal.neoplasm2;
                                this.backColor = this.hitColor;
                                this.puddleLiquid = Liquids.neoplasm;
                                this.puddles = 2;
                                this.puddleRange = 8.0f;
                                this.puddleAmount = 10.0f;
                                this.hitEffect = this.despawnEffect = Fx.neoplasmSplat;
                            }
                        };
                    }
                });
                this.parts.addAll((Object[])new DrawPart[]{new RegionPart("-leg-1"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)30.0f, (float)1.0f), -2.0f, -3.0f, 20.0f));
                        this.x = -21.0f;
                        this.y = -3.0f;
                        this.rotation = -10.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = true;
                    }
                }, new RegionPart("-leg-2"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)31.0f, (float)1.0f), 1.0f, -3.0f, 20.0f));
                        this.x = -26.0f;
                        this.y = -16.0f;
                        this.rotation = -10.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = true;
                    }
                }, new RegionPart("-leg-3"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)32.0f, (float)1.0f), -1.0f, -3.0f, 20.0f));
                        this.x = -23.0f;
                        this.y = -31.0f;
                        this.rotation = -10.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = true;
                    }
                }, new RegionPart("-leg-4"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)33.0f, (float)1.0f), 1.0f, -2.0f, 20.0f));
                        this.x = -19.0f;
                        this.y = -40.0f;
                        this.rotation = -10.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = true;
                    }
                }, new RegionPart("-prot-1"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)30.0f, (float)1.0f), -3.0f, -5.0f, 20.0f));
                        this.x = -24.0f;
                        this.y = 15.0f;
                        this.rotation = 10.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = false;
                    }
                }, new RegionPart("-prot-2"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)29.0f, (float)1.0f), -3.0f, -5.0f, 20.0f));
                        this.x = -14.0f;
                        this.y = 20.0f;
                        this.rotation = 10.0f;
                        this.layerOffset = -0.02f;
                        this.mirror = false;
                    }
                }, new RegionPart("-prot-3"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)29.0f, (float)1.0f), 3.0f, -5.0f, -20.0f));
                        this.x = 14.0f;
                        this.y = 20.0f;
                        this.rotation = -10.0f;
                        this.layerOffset = -0.02f;
                        this.mirror = false;
                    }
                }, new RegionPart("-prot-4"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)30.0f, (float)1.0f), 3.0f, -5.0f, -20.0f));
                        this.x = 24.0f;
                        this.y = 13.0f;
                        this.rotation = -10.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = false;
                    }
                }});
            }
        };
        miserable = new NeoplasmUnitType("walky"){
            {
                this.constructor = LegsUnit::create;
                this.aiController = NeoplasmHugAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmHugAI() : new CommandAI();
                this.drag = 0.1f;
                this.speed = 1.05f;
                this.hitSize = 9.0f;
                this.health = 240.0f;
                this.armor = 2.0f;
                this.legCount = 3;
                this.legMoveSpace = 1.0f;
                this.legLength = 17.5f;
                this.legExtension = -2.15f;
                this.legBaseOffset = 3.0f;
                this.stepShake = 0.0f;
                this.legLengthScl = 1.0f;
                this.rippleScale = 2.0f;
                this.legSpeed = 0.04f;
                this.legSplashDamage = 6.0f;
                this.legSplashRange = 10.0f;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 22.0f;
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.y = 0.0f;
                        this.x = 0.0f;
                        this.reload = 64.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.pewc;
                        this.inaccuracy = 8.0f;
                        this.shoot = new ShootPattern(){
                            {
                                this.shots = 3;
                                this.shotDelay = 4.0f;
                            }
                        };
                        this.bullet = new BasicBulletType(4.8f, 13.0f){
                            {
                                super(arg0, arg1);
                                this.sprite = "bullet";
                                this.backSprite = "bullet";
                                this.homingPower = 0.15f;
                                this.homingDelay = 4.0f;
                                this.width = 7.0f;
                                this.height = 11.0f;
                                this.lifetime = 30.0f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 90.0f;
                                this.backColor = this.trailColor = Pal.neoplasm2;
                                this.hitColor = this.trailColor;
                                this.frontColor = Pal.neoplasm1;
                                this.trailWidth = 1.4f;
                                this.trailLength = 5;
                                this.hitEffect = this.despawnEffect = Fx.hitBulletColor;
                            }
                        };
                    }
                });
            }
        };
        hydroBomber = new BomberUnitType("hydro-bomber"){
            {
                this.constructor = UnitEntity::create;
                this.aiController = SuicideBomberAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new SuicideBomberAI() : new CommandAI();
                this.smokeTrail = RFx.smokeTrailColor;
                this.smokeColor = Liquids.hydrogen.color;
                this.trailChance = 0.55f;
                this.smokeX = -2.0f;
                this.smokeY = -8.0f;
                this.smokeXRand = 4.0f;
                this.range = 550.0f;
                this.targetAir = false;
                this.flying = true;
                this.health = 540.0f;
                this.armor = 3.0f;
                this.hitSize = 9.0f;
                this.speed = 1.95f;
                this.accel = 0.1f;
                this.drag = 0.045f;
                this.rotateSpeed = 4.2f;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 35.0f;
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.y = 0.0f;
                        this.x = 0.0f;
                        this.reload = 6.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.largeExplosion;
                        this.ignoreRotation = true;
                        this.shootCone = 180.0f;
                        this.bullet = new BombBulletType(65.0f, 52.0f){
                            {
                                super(arg0, arg1);
                                this.hitEffect = Fx.massiveExplosion;
                                this.shootEffect = RFx.smokeHydro;
                                this.lifetime = 25.0f;
                                this.speed = 1.1f;
                                this.splashDamage = 160.0f;
                                this.splashDamageRadius = 52.0f;
                                this.buildingDamageMultiplier = 1.35f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 180.0f;
                                this.instantDisappear = true;
                                this.collidesAir = true;
                                this.collidesGround = true;
                                this.killShooter = true;
                            }
                        };
                    }
                });
            }
        };
        kalyx = new NeoplasmUnitType("kalyx"){
            {
                this.constructor = UnitEntity::create;
                this.aiController = NeoplasmFlyingAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmFlyingAI() : new CommandAI();
                this.health = 720.0f;
                this.armor = 4.0f;
                this.hitSize = 11.0f;
                this.targetGround = true;
                this.flying = true;
                this.rotateSpeed = 2.8f;
                this.speed = 1.48f;
                this.accel = 0.09f;
                this.drag = 0.045f;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 30.0f;
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = -1.0f;
                        this.reload = 68.0f;
                        this.showStatSprite = false;
                        this.inaccuracy = 10.0f;
                        this.velocityRnd = 0.1f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.pewc;
                        this.mirror = false;
                        this.shoot = new ShootPattern(){
                            {
                                this.shots = 3;
                                shake = 1.25f;
                                this.shotDelay = 3.0f;
                            }
                        };
                        this.bullet = new MissileBulletType(4.0f, 15.0f){
                            {
                                super(arg0, arg1);
                                this.sprite = "bullet";
                                this.backSprite = "bullet";
                                this.shootEffect = RFx.kalyxShoot;
                                this.smokeEffect = RFx.kalyxSmoke;
                                this.homingPower = 0.16f;
                                this.homingDelay = 5.0f;
                                this.width = 12.0f;
                                this.height = 14.0f;
                                this.lifetime = 75.0f;
                                this.splashDamage = 12.0f;
                                this.splashDamageRadius = 16.0f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 120.0f;
                                this.backColor = this.trailColor = Pal.neoplasm2;
                                this.hitColor = this.trailColor;
                                this.frontColor = Pal.neoplasm1;
                                this.trailChance = 1.0f;
                                this.weaveScale = 5.0f;
                                this.weaveMag = 1.0f;
                                this.hitEffect = this.despawnEffect = Fx.hitBulletColor;
                            }
                        };
                    }
                });
            }
        };
        mule = new NeoplasmUnitType("mule"){
            {
                this.constructor = CrawlUnit::create;
                this.aiController = NeoplasmHugAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmHugAI() : new CommandAI();
                this.health = 1050.0f;
                this.armor = 6.0f;
                this.hitSize = 11.0f;
                this.omniMovement = false;
                this.targetAir = false;
                this.rotateSpeed = 2.4f;
                this.segmentRotSpeed = 0.8f;
                this.crushDamage = 1.6f;
                this.segments = 3;
                this.segmentScl = 3.0f;
                this.segmentPhase = 5.0f;
                this.segmentMag = 0.5f;
                this.speed = 0.95f;
                this.drawBody = false;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 48.0f;
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 0.0f;
                        this.y = 4.0f;
                        this.mirror = false;
                        this.reload = 54.0f;
                        this.shootSound = RSounds.splat;
                        this.bullet = new BasicBulletType(3.8f, 24.0f){
                            {
                                super(arg0, arg1);
                                this.width = 10.0f;
                                this.height = 11.0f;
                                this.lifetime = 25.0f;
                                this.splashDamage = 16.0f;
                                this.splashDamageRadius = 18.0f;
                                this.buildingDamageMultiplier = 1.35f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 150.0f;
                                this.frontColor = Pal.neoplasm1;
                                this.backColor = Pal.neoplasm2;
                                this.puddleLiquid = Liquids.neoplasm;
                                this.puddles = 2;
                                this.puddleAmount = 10.0f;
                                this.puddleRange = 8.0f;
                                this.hitEffect = this.despawnEffect = Fx.neoplasmSplat;
                            }
                        };
                    }
                });
            }
        };
        worm = new NeoplasmUnitType("worm"){
            {
                this.constructor = CrawlUnit::create;
                this.aiController = NeoplasmHugAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmHugAI() : new CommandAI();
                this.health = 190.0f;
                this.armor = 1.0f;
                this.hitSize = 9.0f;
                this.omniMovement = false;
                this.targetAir = false;
                this.rotateSpeed = 3.0f;
                this.segmentRotSpeed = 0.9f;
                this.crushDamage = 0.8f;
                this.segments = 3;
                this.segmentScl = 3.0f;
                this.segmentPhase = 5.0f;
                this.segmentMag = 0.55f;
                this.speed = 1.3f;
                this.drawBody = false;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 22.0f;
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 0.0f;
                        this.y = 3.0f;
                        this.mirror = false;
                        this.reload = 34.0f;
                        this.shootSound = RSounds.splat;
                        this.bullet = new BasicBulletType(3.6f, 12.0f){
                            {
                                super(arg0, arg1);
                                this.width = 7.0f;
                                this.height = 8.0f;
                                this.lifetime = 18.0f;
                                this.buildingDamageMultiplier = 1.25f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 90.0f;
                                this.frontColor = Pal.neoplasm1;
                                this.backColor = Pal.neoplasm2;
                                this.hitEffect = this.despawnEffect = Fx.neoplasmSplat;
                            }
                        };
                    }
                });
            }
        };
        squid = new NeoplasmUnitType("flying-neoplasm-squid"){
            public final DrawPart.PartProgress timeSin = p -> Mathf.absin((float)20.0f, (float)1.0f);
            {
                this.constructor = UnitEntity::create;
                this.aiController = NeoplasmFlyingAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmFlyingAI() : new CommandAI();
                this.speed = 1.5f;
                this.accel = 0.14f;
                this.drag = 0.06f;
                this.flying = true;
                this.health = 520.0f;
                this.armor = 3.0f;
                this.engineOffset = 5.75f;
                this.engineSize = 0.0f;
                this.hitSize = 9.0f;
                this.itemCapacity = 10;
                this.circleTarget = true;
                this.faceTarget = false;
                this.parts.add((Object)new RegionPart("-tentacle"){
                    {
                        super(arg0);
                        this.moves.add((Object)new DrawPart.PartMove(timeSin, 0.0f, 0.0f, 20.0f));
                        this.x = -4.0f;
                        this.y = 0.5f;
                        this.rotation = -10.0f;
                        this.mirror = true;
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.minShootVelocity = 0.5f;
                        this.x = 0.0f;
                        this.shootY = 0.0f;
                        this.reload = 56.0f;
                        this.ejectEffect = Fx.none;
                        this.inaccuracy = 12.0f;
                        this.ignoreRotation = true;
                        this.shootSound = Sounds.none;
                        this.shootCone = 180.0f;
                        this.bullet = new BombBulletType(24.0f, 24.0f){
                            {
                                super(arg0, arg1);
                                this.width = 10.0f;
                                this.height = 14.0f;
                                this.hitEffect = Fx.blastExplosion;
                                this.shootEffect = Fx.none;
                                this.smokeEffect = Fx.none;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 120.0f;
                                this.frontColor = Pal.neoplasm1;
                                this.backColor = Pal.neoplasm2;
                                this.puddleLiquid = Liquids.neoplasm;
                                this.puddleAmount = 16.0f;
                                this.puddleRange = 6.0f;
                                this.puddles = 2;
                            }
                        };
                    }
                });
            }
        };
        blob = new NeoplasmUnitType("vesicle"){
            {
                this.constructor = CrawlUnit::create;
                this.useUnitCap = false;
                this.aiController = SteamHugAI::new;
                this.controller = u -> new SteamHugAI();
                this.health = 30.0f;
                this.speed = 0.9f;
                this.segments = 0;
                this.crushDamage = 0.4f;
                this.omniMovement = false;
                this.targetAir = false;
                this.drawBody = true;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 14.0f;
                    }
                });
            }
        };
        matte = new OrnitopterUnitType("matte"){
            {
                this.constructor = PayloadUnit::create;
                this.useUnitCap = false;
                this.lowAltitude = true;
                this.speed = 2.35f;
                this.accel = 0.08f;
                this.drag = 0.04f;
                this.flying = true;
                this.payloadCapacity = Mathf.sqr((float)0.75f) * 64.0f;
                this.controller = u -> new HelperBlobAI();
                this.armor = 4.0f;
                this.health = 620.0f;
                this.maxRange = this.range = 120.0f;
                this.rotateMoveFirst = true;
                this.rotateSpeed = 6.0f;
                this.fallDriftScl = 60.0f;
                this.hitSize = 16.0f;
                for (final float angle : new float[]{60.0f, -60.0f}) {
                    this.blades.addAll((Object[])new WingBlade[]{new WingBlade(this.name + "-blade"){
                        {
                            super(name);
                            this.x = 4.7f;
                            this.y = 2.0f;
                            this.bladeMaxMoveAngle = angle;
                            this.blurAlpha = 1.0f;
                        }
                    }});
                }
                for (final float angle : new float[]{50.0f, -50.0f}) {
                    this.blades.addAll((Object[])new WingBlade[]{new WingBlade(this.name + "-blade1"){
                        {
                            super(name);
                            this.x = 5.7f;
                            this.y = -0.35f;
                            this.bladeMaxMoveAngle = angle;
                            this.blurAlpha = 1.0f;
                        }
                    }});
                }
            }
        };
        leech = new NeoplasmUnitType("neoplasm-leech"){
            {
                this.flying = true;
                this.lowAltitude = true;
                this.constructor = UnitEntity::create;
                this.aiController = NeoplasmFlyingAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmFlyingAI() : new CommandAI();
                this.health = 640.0f;
                this.armor = 4.0f;
                this.speed = 1.65f;
                this.accel = 0.12f;
                this.drag = 0.05f;
                this.rotateSpeed = 3.2f;
                this.hitSize = 11.0f;
                this.engineSize = 0.0f;
                this.range = 115.0f;
                this.abilities.add((Object)new RepairFieldAbility(35.0f, 180.0f, 88.0f), (Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 28.0f;
                    }
                });
                this.parts.addAll((Object[])new DrawPart[]{new RegionPart("-wing"){
                    {
                        super(arg0);
                        this.x = -8.0f;
                        this.y = -1.5f;
                        this.rotation = -8.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = true;
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)14.0f, (float)1.0f), -1.2f, -1.0f, 0.0f, 0.0f, 18.0f));
                    }
                }, new RegionPart("-sac"){
                    {
                        super(arg0);
                        this.x = 0.0f;
                        this.y = -0.5f;
                        this.layerOffset = 0.01f;
                        this.mirror = false;
                        this.outline = false;
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)18.0f, (float)1.0f), 0.0f, 0.0f, 0.14f, 0.14f, 0.0f));
                    }
                }});
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 0.0f;
                        this.y = 4.0f;
                        this.mirror = false;
                        this.reload = 28.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.lasershoot;
                        this.bullet = new SapBulletType(){
                            {
                                this.length = 115.0f;
                                this.damage = 14.0f;
                                this.sapStrength = 0.65f;
                                this.width = 0.55f;
                                this.color = this.hitColor = Color.valueOf((String)"8ead44");
                                this.knockback = -0.5f;
                                this.lifetime = 18.0f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 90.0f;
                            }
                        };
                    }
                });
            }
        };
        lancer = new NeoplasmUnitType("neoplasm-lancer"){
            {
                this.constructor = LegsUnit::create;
                this.aiController = NeoplasmHugAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmHugAI() : new CommandAI();
                this.health = 780.0f;
                this.armor = 5.0f;
                this.speed = 0.95f;
                this.drag = 0.1f;
                this.hitSize = 11.0f;
                this.range = 215.0f;
                this.targetAir = true;
                this.targetGround = true;
                this.legCount = 4;
                this.legMoveSpace = 1.1f;
                this.legLength = 19.0f;
                this.legExtension = -2.2f;
                this.legBaseOffset = 3.5f;
                this.stepShake = 0.0f;
                this.legLengthScl = 1.0f;
                this.rippleScale = 1.8f;
                this.legSpeed = 0.045f;
                this.legSplashDamage = 8.0f;
                this.legSplashRange = 10.0f;
                this.abilities.add((Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 30.0f;
                    }
                });
                this.parts.add((Object)new RegionPart("-spire"){
                    {
                        super(arg0);
                        this.x = 0.0f;
                        this.y = 3.5f;
                        this.layerOffset = 0.01f;
                        this.mirror = false;
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)24.0f, (float)1.0f), 0.0f, 0.35f, 0.04f, 0.05f, 0.0f), (Object)new DrawPart.PartMove(DrawPart.PartProgress.warmup, 0.0f, 1.4f, 0.06f, 0.08f, 0.0f), (Object)new DrawPart.PartMove(DrawPart.PartProgress.recoil, 0.0f, -2.6f, 0.0f, -0.06f, 0.0f));
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 0.0f;
                        this.y = 9.0f;
                        this.mirror = false;
                        this.reload = 78.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.lasershoot;
                        this.inaccuracy = 1.5f;
                        this.bullet = new BasicBulletType(9.5f, 38.0f){
                            {
                                super(arg0, arg1);
                                this.width = 5.5f;
                                this.height = 16.0f;
                                this.lifetime = 23.0f;
                                this.pierce = true;
                                this.pierceCap = 3;
                                this.pierceBuilding = false;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 150.0f;
                                this.frontColor = Color.valueOf((String)"fbc0ff");
                                this.trailColor = this.hitColor = Color.valueOf((String)"c370c9");
                                this.backColor = this.hitColor;
                                this.trailWidth = 2.2f;
                                this.trailLength = 9;
                                this.hitEffect = this.despawnEffect = RFx.lancerBeamHit;
                            }
                        };
                    }
                });
            }
        };
        behemoth = new NeoplasmUnitType("neoplasm-behemoth"){
            {
                this.constructor = LegsUnit::create;
                this.aiController = NeoplasmHugAI::new;
                this.controller = u -> RUnitTypes.useColonyAI(u) ? new NeoplasmHugAI() : new CommandAI();
                this.health = 7400.0f;
                this.armor = 14.0f;
                this.speed = 0.58f;
                this.drag = 0.12f;
                this.rotateSpeed = 1.6f;
                this.hitSize = 30.0f;
                this.range = 245.0f;
                this.targetAir = false;
                this.targetGround = true;
                this.legCount = 6;
                this.legMoveSpace = 1.0f;
                this.legLength = 28.0f;
                this.legExtension = -4.0f;
                this.legBaseOffset = 6.0f;
                this.stepShake = 0.5f;
                this.legLengthScl = 1.0f;
                this.rippleScale = 2.5f;
                this.legSpeed = 0.04f;
                this.legSplashDamage = 24.0f;
                this.legSplashRange = 20.0f;
                this.abilities.add((Object)new RegenAbility(){
                    {
                        this.percentAmount = 0.006666667f;
                    }
                }, (Object)new LiquidExplodeAbility(){
                    {
                        this.liquid = Liquids.neoplasm;
                        this.amount = 110.0f;
                        this.radAmountScale = 8.0f;
                    }
                });
                this.parts.addAll((Object[])new DrawPart[]{new RegionPart("-mandible"){
                    {
                        super(arg0);
                        this.x = -10.5f;
                        this.y = 15.5f;
                        this.rotation = 4.0f;
                        this.layerOffset = -0.01f;
                        this.mirror = true;
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)34.0f, (float)1.0f), 0.7f, 0.5f, 0.0f, 0.0f, -8.0f), (Object)new DrawPart.PartMove(DrawPart.PartProgress.warmup, 1.4f, 1.6f, 0.0f, 0.0f, -15.0f));
                    }
                }, new RegionPart("-mortar"){
                    {
                        super(arg0);
                        this.x = -10.0f;
                        this.y = -5.0f;
                        this.layerOffset = 0.02f;
                        this.mirror = true;
                        this.outline = false;
                        this.moves.add((Object)new DrawPart.PartMove(p -> Mathf.absin((float)22.0f, (float)1.0f), 0.0f, 0.0f, 0.15f, 0.15f, 0.0f), (Object)new DrawPart.PartMove(DrawPart.PartProgress.recoil, 0.0f, -1.2f, -0.18f, -0.18f, 0.0f));
                    }
                }});
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 0.0f;
                        this.y = 14.0f;
                        this.mirror = false;
                        this.reload = 36.0f;
                        this.inaccuracy = 10.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.splat;
                        this.shoot = new ShootPattern(){
                            {
                                this.shots = 3;
                                this.shotDelay = 3.0f;
                            }
                        };
                        this.bullet = new BasicBulletType(4.5f, 22.0f){
                            {
                                super(arg0, arg1);
                                this.width = 10.0f;
                                this.height = 12.0f;
                                this.lifetime = 28.0f;
                                this.splashDamage = 18.0f;
                                this.splashDamageRadius = 18.0f;
                                this.makeFire = true;
                                this.buildingDamageMultiplier = 1.25f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 150.0f;
                                this.frontColor = Color.valueOf((String)"92dd7e");
                                this.trailColor = this.hitColor = Pal.neoplasm2;
                                this.backColor = this.hitColor;
                                this.puddleLiquid = Liquids.neoplasm;
                                this.puddles = 1;
                                this.puddleAmount = 10.0f;
                                this.puddleRange = 8.0f;
                                this.hitEffect = this.despawnEffect = Fx.neoplasmSplat;
                            }
                        };
                    }
                });
                this.weapons.add((Object)new Weapon(){
                    {
                        this.x = 10.0f;
                        this.y = -5.0f;
                        this.mirror = true;
                        this.alternate = true;
                        this.reload = 95.0f;
                        this.inaccuracy = 5.0f;
                        this.ejectEffect = Fx.none;
                        this.shootSound = RSounds.pewc;
                        this.bullet = new ArtilleryBulletType(3.3f, 26.0f){
                            {
                                super(arg0, arg1);
                                this.width = 13.0f;
                                this.height = 15.0f;
                                this.lifetime = 75.0f;
                                this.splashDamage = 42.0f;
                                this.splashDamageRadius = 28.0f;
                                this.buildingDamageMultiplier = 1.2f;
                                this.status = StatusEffects.corroded;
                                this.statusDuration = 180.0f;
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
                    }
                });
            }
        };
    }
}

