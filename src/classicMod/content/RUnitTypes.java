package classicMod.content;

import arc.graphics.Color;
import arc.math.Mathf;
import classicMod.library.ai.*;
import classicMod.library.unitType.*;
import mindustry.content.*;
import mindustry.entities.abilities.*;
import mindustry.entities.bullet.*;
import mindustry.entities.part.*;
import mindustry.entities.pattern.ShootPattern;
import mindustry.gen.*;
import mindustry.graphics.Pal;
import mindustry.type.*;
import mindustry.type.unit.NeoplasmUnitType;

import static classicMod.ClassicMod.internalMod;
import static mindustry.Vars.tilePayload;

/**
 * Complete Neoplasm biological unit roster using 100% native Neoplasm sprites.
 */
public class RUnitTypes {
    public static UnitType
            blob,
            matte,
            worm,
            mule,
            miserable,
            squid,
            kalyx,
            hydroBomber,
            pallium;

    public static boolean useColonyAI(Unit u) {
        if (u == null || u.team == null) return true;
        return u.team.isAI()
                || (mindustry.Vars.state != null && u.team != mindustry.Vars.state.rules.defaultTeam)
                || classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager.isNeoplasmTeam(u.team);
    }

    public static void load() {
        // Apex heavy aerial superorganism (Stage 3-4)
        pallium = new NeoplasmUnitType("pallium") {{
            flying = true;
            lowAltitude = true;
            constructor = UnitEntity::create;
            aiController = NeoplasmFlyingAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmFlyingAI() : new mindustry.ai.types.CommandAI();
            health = 2400f;
            armor = 7f;
            hitSize = 36f;
            accel = 0.08f;
            speed = 0.95f;
            drag = 0.05f;
            rotateSpeed = 1.4f;
            range = 310f;
            engineSize = 0f;

            abilities.add(
                    new RegenAbility() {{
                        percentAmount = 1f / 90f;
                    }},
                    new LiquidExplodeAbility() {{
                        liquid = Liquids.neoplasm;
                        amount = 140f;
                        radAmountScale = 10f;
                    }}
            );

            weapons.add(new Weapon(internalMod + "-pallium-head") {{
                x = -2f;
                y = 39f;
                reload = 28f;
                rotateSpeed = 1.8f;
                rotationLimit = 75f;
                ejectEffect = Fx.none;
                shootSound = RSounds.lasershoot;
                inaccuracy = 4f;
                mirror = top = false;
                rotate = true;
                recoil = 0f;

                bullet = new LaserBulletType(68f) {{
                    width = 16f;
                    length = 320f;
                    lifetime = 26f;
                    buildingDamageMultiplier = 1.35f;
                    status = StatusEffects.corroded;
                    statusDuration = 240f;
                    hitColor = trailColor = Pal.neoplasm2;
                    colors = new Color[]{Pal.neoplasm2, Pal.neoplasmMid, Pal.neoplasm1};
                    hitEffect = despawnEffect = Fx.hitBulletColor;
                }};
            }});

            // Secondary caustic bio-glob barrage
            weapons.add(new Weapon() {{
                x = 18f;
                y = 8f;
                mirror = true;
                alternate = true;
                reload = 52f;
                inaccuracy = 8f;
                shootSound = RSounds.pewc;
                bullet = new BasicBulletType(4.5f, 36f) {{
                    width = 11f;
                    height = 14f;
                    lifetime = 64f;
                    splashDamage = 28f;
                    splashDamageRadius = 22f;
                    homingPower = 0.12f;
                    homingDelay = 6f;
                    status = StatusEffects.corroded;
                    statusDuration = 180f;
                    frontColor = Pal.neoplasm1;
                    backColor = trailColor = hitColor = Pal.neoplasm2;
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 2;
                    puddleRange = 8f;
                    puddleAmount = 12f;
                    hitEffect = despawnEffect = Fx.neoplasmSplat;
                }};
            }});

            parts.addAll(
                    new RegionPart("-leg-1") {{
                        moves.add(new PartMove(p -> Mathf.absin(30f, 1f), -2, -3, 20));
                        x = -21f; y = -3f; rotation = -10; layerOffset = -0.01f; mirror = true;
                    }},
                    new RegionPart("-leg-2") {{
                        moves.add(new PartMove(p -> Mathf.absin(31f, 1f), 1, -3, 20));
                        x = -26f; y = -16f; rotation = -10; layerOffset = -0.01f; mirror = true;
                    }},
                    new RegionPart("-leg-3") {{
                        moves.add(new PartMove(p -> Mathf.absin(32f, 1f), -1, -3, 20));
                        x = -23f; y = -31f; rotation = -10; layerOffset = -0.01f; mirror = true;
                    }},
                    new RegionPart("-leg-4") {{
                        moves.add(new PartMove(p -> Mathf.absin(33f, 1f), 1, -2, 20));
                        x = -19f; y = -40f; rotation = -10; layerOffset = -0.01f; mirror = true;
                    }},
                    new RegionPart("-prot-1") {{
                        moves.add(new PartMove(p -> Mathf.absin(30f, 1f), -3, -5, 20));
                        x = -24f; y = 15f; rotation = 10; layerOffset = -0.01f; mirror = false;
                    }},
                    new RegionPart("-prot-2") {{
                        moves.add(new PartMove(p -> Mathf.absin(29f, 1f), -3, -5, 20));
                        x = -14f; y = 20f; rotation = 10; layerOffset = -0.02f; mirror = false;
                    }},
                    new RegionPart("-prot-3") {{
                        moves.add(new PartMove(p -> Mathf.absin(29f, 1f), 3, -5, -20));
                        x = 14f; y = 20f; rotation = -10; layerOffset = -0.02f; mirror = false;
                    }},
                    new RegionPart("-prot-4") {{
                        moves.add(new PartMove(p -> Mathf.absin(30f, 1f), 3, -5, -20));
                        x = 24f; y = 13f; rotation = -10; layerOffset = -0.01f; mirror = false;
                    }}
            );
        }};

        // Three-legged ranged caustic skirmisher
        miserable = new NeoplasmUnitType("walky") {{
            constructor = LegsUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();
            drag = 0.1f;
            speed = 1.15f;
            hitSize = 9f;
            health = 240f;
            armor = 2f;

            legCount = 3;
            legMoveSpace = 1f;
            legLength = 17.5f;
            legExtension = -2.15f;
            legBaseOffset = 3f;
            stepShake = 0f;
            legLengthScl = 1f;
            rippleScale = 2f;
            legSpeed = 0.2f / 5f;
            legSplashDamage = 8f;
            legSplashRange = 12f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 28f;
            }});

            weapons.add(new Weapon() {{
                x = y = 0f;
                reload = 52f;
                ejectEffect = Fx.none;
                shootSound = RSounds.pewc;
                inaccuracy = 8f;

                shoot = new ShootPattern() {{
                    shots = 3;
                    shotDelay = 3f;
                }};

                bullet = new BasicBulletType(5.2f, 20f) {{
                    backSprite = sprite = "bullet";
                    homingPower = 0.19f;
                    homingDelay = 4f;
                    width = 7f;
                    height = 12f;
                    lifetime = 32f;
                    status = StatusEffects.corroded;
                    statusDuration = 120f;
                    hitColor = backColor = trailColor = Pal.neoplasm2;
                    frontColor = Pal.neoplasm1;
                    trailWidth = 1.5f;
                    trailLength = 5;
                    hitEffect = despawnEffect = Fx.hitBulletColor;
                }};
            }});
        }};

        // Anti-turret pressurized hydrogen suicide flyer
        hydroBomber = new BomberUnitType("hydro-bomber") {{
            constructor = UnitEntity::create;
            aiController = SuicideBomberAI::new;
            controller = u -> useColonyAI(u) ? new SuicideBomberAI() : new mindustry.ai.types.CommandAI();
            smokeTrail = RFx.smokeTrailColor;
            smokeColor = Liquids.hydrogen.color;
            trailChance = 0.55f;
            smokeX = -2f;
            smokeY = -8f;
            smokeXRand = 4f;
            range = 550f;

            targetAir = false;
            flying = true;
            health = 280f;
            armor = 2f;
            hitSize = 9f;
            speed = 2.25f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 45f;
            }});

            weapons.add(new Weapon() {{
                x = y = 0f;
                reload = 6f;
                ejectEffect = Fx.none;
                shootSound = RSounds.largeExplosion;
                ignoreRotation = true;
                shootCone = 180f;

                bullet = new BombBulletType(85f, 62f) {{
                    hitEffect = Fx.massiveExplosion;
                    shootEffect = RFx.smokeHydro;
                    lifetime = 25f;
                    speed = 1.1f;
                    splashDamage = 220f;
                    splashDamageRadius = 64f;
                    buildingDamageMultiplier = 1.5f;
                    status = StatusEffects.corroded;
                    statusDuration = 240f;
                    instantDisappear = true;
                    collidesAir = true;
                    collidesGround = true;
                    killShooter = true;
                }};
            }});
        }};

        // Agile mid-tier aerial caustic missile hunter
        kalyx = new NeoplasmUnitType("kalyx") {{
            constructor = UnitEntity::create;
            aiController = NeoplasmFlyingAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmFlyingAI() : new mindustry.ai.types.CommandAI();

            health = 320f;
            armor = 2f;
            hitSize = 11f;
            targetGround = true;
            flying = true;
            rotateSpeed = 3.0f;
            speed = 1.6f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 36f;
            }});

            weapons.add(new Weapon() {{
                x = -1f;
                reload = 54f;
                showStatSprite = false;
                inaccuracy = 10f;
                velocityRnd = 0.1f;
                ejectEffect = Fx.none;
                shootSound = RSounds.pewc;
                mirror = false;
                shoot = new ShootPattern() {{
                    shots = 3;
                    shake = 1.25f;
                    shotDelay = 2f;
                }};
                bullet = new MissileBulletType(4.2f, 22f) {{
                    backSprite = sprite = "bullet";
                    shootEffect = RFx.kalyxShoot;
                    smokeEffect = RFx.kalyxSmoke;
                    homingPower = 0.19f;
                    homingDelay = 4f;
                    width = 14f;
                    height = 15f;
                    lifetime = 80f;
                    splashDamage = 18f;
                    splashDamageRadius = 18f;
                    status = StatusEffects.corroded;
                    statusDuration = 150f;
                    hitColor = backColor = trailColor = Pal.neoplasm2;
                    frontColor = Pal.neoplasm1;
                    trailChance = 1f;
                    weaveScale = 5f;
                    weaveMag = 1f;
                    hitEffect = despawnEffect = Fx.hitBulletColor;
                }};
            }});
        }};

        // Heavy armored siege crawler (fixed: real crushDamage + caustic ram spit + neoplasm burst!)
        mule = new NeoplasmUnitType("mule") {{
            constructor = CrawlUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();

            health = 520f;
            armor = 4f;
            hitSize = 11f;
            omniMovement = false;
            targetAir = false;
            rotateSpeed = 2.6f;
            segmentRotSpeed = 0.8f;
            crushDamage = 2.2f;

            segments = 3;
            segmentScl = 3f;
            segmentPhase = 5f;
            segmentMag = 0.5f;
            speed = 1.05f;
            drawBody = false;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 65f;
            }});

            weapons.add(new Weapon() {{
                x = 0f;
                y = 4f;
                mirror = false;
                reload = 42f;
                shootSound = RSounds.splat;
                bullet = new BasicBulletType(4.0f, 34f) {{
                    width = 10f;
                    height = 11f;
                    lifetime = 26f;
                    splashDamage = 24f;
                    splashDamageRadius = 20f;
                    buildingDamageMultiplier = 1.5f;
                    status = StatusEffects.corroded;
                    statusDuration = 180f;
                    frontColor = Pal.neoplasm1;
                    backColor = Pal.neoplasm2;
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 2;
                    puddleAmount = 14f;
                    puddleRange = 8f;
                    hitEffect = despawnEffect = Fx.neoplasmSplat;
                }};
            }});
        }};

        // Fast segmented swarm crawler (fixed: real crushDamage + acid bite!)
        worm = new NeoplasmUnitType("worm") {{
            constructor = CrawlUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();

            health = 220f;
            armor = 1.5f;
            hitSize = 9f;
            omniMovement = false;
            targetAir = false;
            rotateSpeed = 3.2f;
            segmentRotSpeed = 0.9f;
            crushDamage = 1.4f;

            segments = 3;
            segmentScl = 3f;
            segmentPhase = 5f;
            segmentMag = 0.55f;
            speed = 1.45f;
            drawBody = false;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 30f;
            }});

            weapons.add(new Weapon() {{
                x = 0f;
                y = 3f;
                mirror = false;
                reload = 26f;
                shootSound = RSounds.splat;
                bullet = new BasicBulletType(3.8f, 18f) {{
                    width = 7f;
                    height = 8f;
                    lifetime = 18f;
                    buildingDamageMultiplier = 1.35f;
                    status = StatusEffects.corroded;
                    statusDuration = 120f;
                    frontColor = Pal.neoplasm1;
                    backColor = Pal.neoplasm2;
                    hitEffect = despawnEffect = Fx.neoplasmSplat;
                }};
            }});
        }};

        // Tentacled circling aerial bomber
        squid = new NeoplasmUnitType("flying-neoplasm-squid") {
            public final DrawPart.PartProgress timeSin = p -> Mathf.absin(20f, 1f);

            {
                constructor = UnitEntity::create;
                aiController = NeoplasmFlyingAI::new;
                controller = u -> useColonyAI(u) ? new NeoplasmFlyingAI() : new mindustry.ai.types.CommandAI();
                speed = 1.65f;
                accel = 0.15f;
                drag = 0.06f;
                flying = true;
                health = 160f;
                armor = 1f;
                engineOffset = 5.75f;
                engineSize = 0f;
                hitSize = 9f;
                itemCapacity = 10;
                circleTarget = true;
                faceTarget = false;

                parts.add(new RegionPart("-tentacle") {{
                    moves.add(new PartMove(timeSin, 0, 0, 20));
                    x = -4f;
                    y = 0.5f;
                    rotation = -10;
                    mirror = true;
                }});

                weapons.add(new Weapon() {{
                    minShootVelocity = 0.5f;
                    x = 0f;
                    shootY = 0f;
                    reload = 44f;
                    ejectEffect = Fx.none;
                    inaccuracy = 12f;
                    ignoreRotation = true;
                    shootSound = Sounds.none;
                    shootCone = 180f;
                    bullet = new BombBulletType(34f, 28f) {{
                        width = 10f;
                        height = 14f;
                        hitEffect = Fx.blastExplosion;
                        shootEffect = Fx.none;
                        smokeEffect = Fx.none;
                        status = StatusEffects.corroded;
                        statusDuration = 150f;
                        frontColor = Pal.neoplasm1;
                        backColor = Pal.neoplasm2;
                        puddleLiquid = Liquids.neoplasm;
                        puddleAmount = 22f;
                        puddleRange = 6f;
                        puddles = 3;
                    }};
                }});
            }
        };

        // Steam-vent colonizer organism
        blob = new NeoplasmUnitType("vesicle") {{
            constructor = CrawlUnit::create;
            useUnitCap = false;
            aiController = SteamHugAI::new;
            controller = u -> new SteamHugAI();
            health = 35f;
            speed = 1.05f;
            segments = 0;
            crushDamage = 0.6f;
            omniMovement = false;
            targetAir = false;
            drawBody = true;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 18f;
            }});
        }};

        // Bio-ornithopter carrier rescuing stranded Vesicles to colonize distant vents
        matte = new OrnitopterUnitType("matte") {{
            constructor = PayloadUnit::create;
            useUnitCap = false;
            lowAltitude = true;
            speed = 2.8f;
            accel = 0.08f;
            drag = 0.04f;
            flying = true;
            payloadCapacity = Mathf.sqr(0.75f) * tilePayload;
            controller = u -> new HelperBlobAI();

            armor = 2f;
            health = 260f;
            range = 15 * 8f;
            maxRange = range;
            rotateMoveFirst = true;
            rotateSpeed = 6f;
            fallDriftScl = 60f;
            hitSize = 16f;

            for (float angle : new float[]{60, -60}) {
                blades.addAll(new WingBlade(name + "-blade") {{
                    x = 4.7f;
                    y = 2f;
                    bladeMaxMoveAngle = angle;
                    blurAlpha = 1f;
                }});
            }

            for (float angle : new float[]{50, -50}) {
                blades.addAll(new WingBlade(name + "-blade1") {{
                    x = 5.7f;
                    y = -0.35f;
                    bladeMaxMoveAngle = angle;
                    blurAlpha = 1f;
                }});
            }
        }};
    }
}
