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
            pallium,
            leech,
            lancer,
            behemoth,
            mite,
            weaver;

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
            health = 2000f;
            armor = 5f;
            hitSize = 36f;
            accel = 0.08f;
            speed = 0.88f;
            drag = 0.05f;
            rotateSpeed = 1.4f;
            range = 285f;
            engineSize = 0f;

            abilities.add(
                    new RegenAbility() {{
                        percentAmount = 1f / 140f;
                    }},
                    new LiquidExplodeAbility() {{
                        liquid = Liquids.neoplasm;
                        amount = 100f;
                        radAmountScale = 8f;
                    }}
            );

            weapons.add(new Weapon(internalMod + "-pallium-head") {{
                x = -2f;
                y = 39f;
                reload = 36f;
                rotateSpeed = 1.8f;
                rotationLimit = 75f;
                ejectEffect = Fx.none;
                shootSound = RSounds.lasershoot;
                inaccuracy = 4f;
                mirror = top = false;
                rotate = true;
                recoil = 0f;

                bullet = new LaserBulletType(48f) {{
                    width = 14f;
                    length = 290f;
                    lifetime = 24f;
                    buildingDamageMultiplier = 1.2f;
                    status = StatusEffects.corroded;
                    statusDuration = 180f;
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
                reload = 64f;
                inaccuracy = 8f;
                shootSound = RSounds.pewc;
                bullet = new BasicBulletType(4.4f, 24f) {{
                    width = 10f;
                    height = 13f;
                    lifetime = 60f;
                    splashDamage = 18f;
                    splashDamageRadius = 20f;
                    homingPower = 0.1f;
                    homingDelay = 6f;
                    status = StatusEffects.corroded;
                    statusDuration = 150f;
                    frontColor = Pal.neoplasm1;
                    backColor = trailColor = hitColor = Pal.neoplasm2;
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 2;
                    puddleRange = 8f;
                    puddleAmount = 10f;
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
            speed = 1.05f;
            hitSize = 9f;
            health = 180f;
            armor = 1f;

            legCount = 3;
            legMoveSpace = 1f;
            legLength = 17.5f;
            legExtension = -2.15f;
            legBaseOffset = 3f;
            stepShake = 0f;
            legLengthScl = 1f;
            rippleScale = 2f;
            legSpeed = 0.2f / 5f;
            legSplashDamage = 6f;
            legSplashRange = 10f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 22f;
            }});

            weapons.add(new Weapon() {{
                x = y = 0f;
                reload = 64f;
                ejectEffect = Fx.none;
                shootSound = RSounds.pewc;
                inaccuracy = 8f;

                shoot = new ShootPattern() {{
                    shots = 3;
                    shotDelay = 4f;
                }};

                bullet = new BasicBulletType(4.8f, 13f) {{
                    backSprite = sprite = "bullet";
                    homingPower = 0.15f;
                    homingDelay = 4f;
                    width = 7f;
                    height = 11f;
                    lifetime = 30f;
                    status = StatusEffects.corroded;
                    statusDuration = 90f;
                    hitColor = backColor = trailColor = Pal.neoplasm2;
                    frontColor = Pal.neoplasm1;
                    trailWidth = 1.4f;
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
            health = 185f;
            armor = 1f;
            hitSize = 9f;
            speed = 1.95f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 35f;
            }});

            weapons.add(new Weapon() {{
                x = y = 0f;
                reload = 6f;
                ejectEffect = Fx.none;
                shootSound = RSounds.largeExplosion;
                ignoreRotation = true;
                shootCone = 180f;

                bullet = new BombBulletType(65f, 52f) {{
                    hitEffect = Fx.massiveExplosion;
                    shootEffect = RFx.smokeHydro;
                    lifetime = 25f;
                    speed = 1.1f;
                    splashDamage = 160f;
                    splashDamageRadius = 52f;
                    buildingDamageMultiplier = 1.35f;
                    status = StatusEffects.corroded;
                    statusDuration = 180f;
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

            health = 250f;
            armor = 2f;
            hitSize = 11f;
            targetGround = true;
            flying = true;
            rotateSpeed = 2.8f;
            speed = 1.48f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 30f;
            }});

            weapons.add(new Weapon() {{
                x = -1f;
                reload = 68f;
                showStatSprite = false;
                inaccuracy = 10f;
                velocityRnd = 0.1f;
                ejectEffect = Fx.none;
                shootSound = RSounds.pewc;
                mirror = false;
                shoot = new ShootPattern() {{
                    shots = 3;
                    shake = 1.25f;
                    shotDelay = 3f;
                }};
                bullet = new MissileBulletType(4.0f, 15f) {{
                    backSprite = sprite = "bullet";
                    shootEffect = RFx.kalyxShoot;
                    smokeEffect = RFx.kalyxSmoke;
                    homingPower = 0.16f;
                    homingDelay = 5f;
                    width = 12f;
                    height = 14f;
                    lifetime = 75f;
                    splashDamage = 12f;
                    splashDamageRadius = 16f;
                    status = StatusEffects.corroded;
                    statusDuration = 120f;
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

            health = 400f;
            armor = 3f;
            hitSize = 11f;
            omniMovement = false;
            targetAir = false;
            rotateSpeed = 2.4f;
            segmentRotSpeed = 0.8f;
            crushDamage = 1.6f;

            segments = 3;
            segmentScl = 3f;
            segmentPhase = 5f;
            segmentMag = 0.5f;
            speed = 0.95f;
            drawBody = false;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 48f;
            }});

            weapons.add(new Weapon() {{
                x = 0f;
                y = 4f;
                mirror = false;
                reload = 54f;
                shootSound = RSounds.splat;
                bullet = new BasicBulletType(3.8f, 24f) {{
                    width = 10f;
                    height = 11f;
                    lifetime = 25f;
                    splashDamage = 16f;
                    splashDamageRadius = 18f;
                    buildingDamageMultiplier = 1.35f;
                    status = StatusEffects.corroded;
                    statusDuration = 150f;
                    frontColor = Pal.neoplasm1;
                    backColor = Pal.neoplasm2;
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 2;
                    puddleAmount = 10f;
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

            health = 135f;
            armor = 1f;
            hitSize = 9f;
            omniMovement = false;
            targetAir = false;
            rotateSpeed = 3.0f;
            segmentRotSpeed = 0.9f;
            crushDamage = 0.8f;

            segments = 3;
            segmentScl = 3f;
            segmentPhase = 5f;
            segmentMag = 0.55f;
            speed = 1.30f;
            drawBody = false;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 22f;
            }});

            weapons.add(new Weapon() {{
                x = 0f;
                y = 3f;
                mirror = false;
                reload = 34f;
                shootSound = RSounds.splat;
                bullet = new BasicBulletType(3.6f, 12f) {{
                    width = 7f;
                    height = 8f;
                    lifetime = 18f;
                    buildingDamageMultiplier = 1.25f;
                    status = StatusEffects.corroded;
                    statusDuration = 90f;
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
                speed = 1.50f;
                accel = 0.14f;
                drag = 0.06f;
                flying = true;
                health = 130f;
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
                    reload = 56f;
                    ejectEffect = Fx.none;
                    inaccuracy = 12f;
                    ignoreRotation = true;
                    shootSound = Sounds.none;
                    shootCone = 180f;
                    bullet = new BombBulletType(24f, 24f) {{
                        width = 10f;
                        height = 14f;
                        hitEffect = Fx.blastExplosion;
                        shootEffect = Fx.none;
                        smokeEffect = Fx.none;
                        status = StatusEffects.corroded;
                        statusDuration = 120f;
                        frontColor = Pal.neoplasm1;
                        backColor = Pal.neoplasm2;
                        puddleLiquid = Liquids.neoplasm;
                        puddleAmount = 16f;
                        puddleRange = 6f;
                        puddles = 2;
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
            health = 30f;
            speed = 0.90f;
            segments = 0;
            crushDamage = 0.4f;
            omniMovement = false;
            targetAir = false;
            drawBody = true;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 14f;
            }});
        }};

        // Bio-ornithopter carrier rescuing stranded Vesicles to colonize distant vents
        matte = new OrnitopterUnitType("matte") {{
            constructor = PayloadUnit::create;
            useUnitCap = false;
            lowAltitude = true;
            speed = 2.35f;
            accel = 0.08f;
            drag = 0.04f;
            flying = true;
            payloadCapacity = Mathf.sqr(0.75f) * tilePayload;
            controller = u -> new HelperBlobAI();

            armor = 1f;
            health = 210f;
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

        // Flying bioluminescent bio-medic & sap skirmisher (Stage 2+)
        leech = new NeoplasmUnitType("neoplasm-leech") {{
            flying = true;
            lowAltitude = true;
            constructor = UnitEntity::create;
            aiController = NeoplasmFlyingAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmFlyingAI() : new mindustry.ai.types.CommandAI();
            health = 190f;
            armor = 1f;
            speed = 1.65f;
            accel = 0.12f;
            drag = 0.05f;
            rotateSpeed = 3.2f;
            hitSize = 11f;
            engineSize = 0f;
            range = 115f;

            abilities.add(
                    new RepairFieldAbility(35f, 180f, 88f),
                    new LiquidExplodeAbility() {{
                        liquid = Liquids.neoplasm;
                        amount = 28f;
                    }}
            );

            // Animated undulating manta wings + pulsing dorsal mossy bio-medic bladder
            parts.addAll(
                    new RegionPart("-wing") {{
                        x = -8.0f;
                        y = -1.5f;
                        rotation = -8f;
                        layerOffset = -0.01f;
                        mirror = true;
                        moves.add(new PartMove(p -> Mathf.absin(14f, 1f), -1.2f, -1.0f, 0f, 0f, 18f));
                    }},
                    new RegionPart("-sac") {{
                        x = 0f;
                        y = -0.5f;
                        layerOffset = 0.01f;
                        mirror = false;
                        outline = false;
                        moves.add(new PartMove(p -> Mathf.absin(18f, 1f), 0f, 0f, 0.14f, 0.14f, 0f));
                    }}
            );

            weapons.add(new Weapon() {{
                x = 0f;
                y = 4f;
                mirror = false;
                reload = 28f;
                ejectEffect = Fx.none;
                shootSound = RSounds.lasershoot;
                bullet = new SapBulletType() {{
                    length = 115f;
                    damage = 14f;
                    sapStrength = 0.65f;
                    width = 0.55f;
                    color = hitColor = Color.valueOf("8ead44");
                    knockback = -0.5f;
                    lifetime = 18f;
                    status = StatusEffects.corroded;
                    statusDuration = 90f;
                }};
            }});
        }};

        // Four-legged crystalline piercing ground+air sniper walker (Stage 2+)
        lancer = new NeoplasmUnitType("neoplasm-lancer") {{
            constructor = LegsUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();
            health = 240f;
            armor = 2f;
            speed = 0.95f;
            drag = 0.1f;
            hitSize = 11f;
            range = 215f;
            targetAir = true;
            targetGround = true;

            legCount = 4;
            legMoveSpace = 1.1f;
            legLength = 19f;
            legExtension = -2.2f;
            legBaseOffset = 3.5f;
            stepShake = 0f;
            legLengthScl = 1f;
            rippleScale = 1.8f;
            legSpeed = 0.18f / 4f;
            legSplashDamage = 8f;
            legSplashRange = 10f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 30f;
            }});

            // Animated dorsal lavender crystal spire: breathes idle, extends on aim warmup, kicks back on firing!
            parts.add(new RegionPart("-spire") {{
                x = 0f;
                y = 3.5f;
                layerOffset = 0.01f;
                mirror = false;
                moves.add(
                        new PartMove(p -> Mathf.absin(24f, 1f), 0f, 0.35f, 0.04f, 0.05f, 0f),
                        new PartMove(PartProgress.warmup, 0f, 1.4f, 0.06f, 0.08f, 0f),
                        new PartMove(PartProgress.recoil, 0f, -2.6f, 0f, -0.06f, 0f)
                );
            }});

            weapons.add(new Weapon() {{
                x = 0f;
                y = 9f;
                mirror = false;
                reload = 78f;
                ejectEffect = Fx.none;
                shootSound = RSounds.lasershoot;
                inaccuracy = 1.5f;

                bullet = new BasicBulletType(9.5f, 38f) {{
                    width = 5.5f;
                    height = 16f;
                    lifetime = 23f;
                    pierce = true;
                    pierceCap = 3;
                    pierceBuilding = false;
                    status = StatusEffects.corroded;
                    statusDuration = 150f;
                    frontColor = Color.valueOf("fbc0ff");
                    backColor = trailColor = hitColor = Color.valueOf("c370c9");
                    trailWidth = 2.2f;
                    trailLength = 9;
                    hitEffect = despawnEffect = RFx.lancerBeamHit;
                }};
            }});
        }};

        // Apex six-legged ground siege juggernaut counterpart to aerial Pallium (Stage 3-4)
        behemoth = new NeoplasmUnitType("neoplasm-behemoth") {{
            constructor = LegsUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();
            health = 2200f;
            armor = 7f;
            speed = 0.58f;
            drag = 0.12f;
            rotateSpeed = 1.6f;
            hitSize = 30f;
            range = 245f;
            targetAir = false;
            targetGround = true;

            legCount = 6;
            legMoveSpace = 1.0f;
            legLength = 28f;
            legExtension = -4f;
            legBaseOffset = 6f;
            stepShake = 0.5f;
            legLengthScl = 1f;
            rippleScale = 2.5f;
            legSpeed = 0.16f / 4f;
            legSplashDamage = 24f;
            legSplashRange = 20f;

            abilities.add(
                    new RegenAbility() {{
                        percentAmount = 1f / 150f;
                    }},
                    new LiquidExplodeAbility() {{
                        liquid = Liquids.neoplasm;
                        amount = 110f;
                        radAmountScale = 8f;
                    }}
            );

            // Animated articulated front chitin mandibles + twin pulsing dorsal caustic mortar sacs!
            parts.addAll(
                    new RegionPart("-mandible") {{
                        x = -10.5f;
                        y = 15.5f;
                        rotation = 4f;
                        layerOffset = -0.01f;
                        mirror = true;
                        moves.add(
                                new PartMove(p -> Mathf.absin(34f, 1f), 0.7f, 0.5f, 0f, 0f, -8f),
                                new PartMove(PartProgress.warmup, 1.4f, 1.6f, 0f, 0f, -15f)
                        );
                    }},
                    new RegionPart("-mortar") {{
                        x = -10.0f;
                        y = -5.0f;
                        layerOffset = 0.02f;
                        mirror = true;
                        outline = false;
                        moves.add(
                                new PartMove(p -> Mathf.absin(22f, 1f), 0f, 0f, 0.15f, 0.15f, 0f),
                                new PartMove(PartProgress.recoil, 0f, -1.2f, -0.18f, -0.18f, 0f)
                        );
                    }}
            );

            // Primary maw: close-range incendiary magma-bile burst
            weapons.add(new Weapon() {{
                x = 0f;
                y = 14f;
                mirror = false;
                reload = 36f;
                inaccuracy = 10f;
                ejectEffect = Fx.none;
                shootSound = RSounds.splat;
                shoot = new ShootPattern() {{
                    shots = 3;
                    shotDelay = 3f;
                }};
                bullet = new BasicBulletType(4.5f, 22f) {{
                    width = 10f;
                    height = 12f;
                    lifetime = 28f;
                    splashDamage = 18f;
                    splashDamageRadius = 18f;
                    makeFire = true;
                    buildingDamageMultiplier = 1.25f;
                    status = StatusEffects.corroded;
                    statusDuration = 150f;
                    frontColor = Color.valueOf("92dd7e");
                    backColor = trailColor = hitColor = Pal.neoplasm2;
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 1;
                    puddleAmount = 10f;
                    puddleRange = 8f;
                    hitEffect = despawnEffect = Fx.neoplasmSplat;
                }};
            }});

            // Twin dorsal caustic siege mortars firing right out of the animated mortar sacs
            weapons.add(new Weapon() {{
                x = 10f;
                y = -5f;
                mirror = true;
                alternate = true;
                reload = 95f;
                inaccuracy = 5f;
                ejectEffect = Fx.none;
                shootSound = RSounds.pewc;
                bullet = new ArtilleryBulletType(3.3f, 26f) {{
                    width = 13f;
                    height = 15f;
                    lifetime = 75f;
                    splashDamage = 42f;
                    splashDamageRadius = 28f;
                    buildingDamageMultiplier = 1.2f;
                    status = StatusEffects.corroded;
                    statusDuration = 180f;
                    frontColor = Color.valueOf("8ead44");
                    backColor = trailColor = hitColor = Pal.neoplasm2;
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 2;
                    puddleAmount = 12f;
                    puddleRange = 12f;
                    hitEffect = despawnEffect = RFx.mortarSplat;
                }};
            }});
        }};

        // Agile 4-legged caustic skitterer (Stage 1-2 Swarm / Flanker — strict ore-fed!)
        mite = new NeoplasmUnitType("neoplasm-mite") {{
            constructor = LegsUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();
            health = 95f;
            armor = 0f;
            hitSize = 7f;
            speed = 1.55f;
            rotateSpeed = 6.2f;
            legCount = 4;
            legLength = 7.5f;
            legBaseOffset = 2f;
            legExtension = -1f;
            legMoveSpace = 1.35f;
            legSpeed = 0.45f;
            groundLayer = mindustry.graphics.Layer.legUnit - 1f;

            abilities.add(new LiquidExplodeAbility() {{
                liquid = Liquids.neoplasm;
                amount = 16f;
                radAmountScale = 4f;
            }});

            weapons.add(new Weapon() {{
                x = 0f;
                y = 4f;
                mirror = false;
                reload = 24f;
                inaccuracy = 6f;
                ejectEffect = Fx.none;
                shootSound = RSounds.splat;
                bullet = new BasicBulletType(4.2f, 11f) {{
                    width = 6f;
                    height = 8f;
                    lifetime = 16f;
                    buildingDamageMultiplier = 1.2f;
                    status = StatusEffects.corroded;
                    statusDuration = 100f;
                    frontColor = Color.valueOf("92dd7e");
                    backColor = Pal.neoplasm2;
                    hitEffect = despawnEffect = RFx.blightBurst;
                }};
            }});
        }};

        // 6-legged corrosive brood-weaver with pulsing dorsal venom sac & gentle ally mend pulse (Stage 2-3!)
        weaver = new NeoplasmUnitType("neoplasm-weaver") {{
            constructor = LegsUnit::create;
            aiController = NeoplasmHugAI::new;
            controller = u -> useColonyAI(u) ? new NeoplasmHugAI() : new mindustry.ai.types.CommandAI();
            health = 520f;
            armor = 3f;
            hitSize = 14f;
            speed = 0.88f;
            rotateSpeed = 3.4f;
            legCount = 6;
            legLength = 14f;
            legBaseOffset = 4f;
            legExtension = -2f;
            legMoveSpace = 1.15f;
            legSpeed = 0.30f;
            hovering = true;
            allowLegStep = true;

            abilities.add(
                    new RepairFieldAbility(28f, 150f, 64f) {{
                        healEffect = RFx.weaverMend;
                        activeEffect = RFx.weaverMend;
                    }},
                    new LiquidExplodeAbility() {{
                        liquid = Liquids.neoplasm;
                        amount = 42f;
                        radAmountScale = 6f;
                    }}
            );

            // Animated pulsing lavender-green dorsal venom sac!
            parts.add(new RegionPart("-sac") {{
                x = 0f;
                y = 0f;
                layerOffset = 0.02f;
                mirror = false;
                outline = false;
                moves.add(
                        new PartMove(p -> Mathf.absin(20f, 1f), 0f, 0f, 0.14f, 0.14f, 0f),
                        new PartMove(PartProgress.recoil, 0f, -0.8f, -0.14f, -0.14f, 0f)
                );
            }});

            // Twin corrosive venom spinnerets lobbing short-range splash globules
            weapons.add(new Weapon() {{
                x = 5.5f;
                y = 6f;
                mirror = true;
                alternate = true;
                reload = 42f;
                inaccuracy = 7f;
                ejectEffect = Fx.none;
                shootSound = RSounds.splat;
                bullet = new ArtilleryBulletType(3.6f, 22f) {{
                    width = 9f;
                    height = 10f;
                    lifetime = 42f;
                    splashDamage = 24f;
                    splashDamageRadius = 22f;
                    collidesAir = true;
                    status = StatusEffects.corroded;
                    statusDuration = 160f;
                    frontColor = Color.valueOf("fbc0ff");
                    backColor = trailColor = Color.valueOf("c370c9");
                    puddleLiquid = Liquids.neoplasm;
                    puddles = 2;
                    puddleAmount = 10f;
                    puddleRange = 8f;
                    hitEffect = despawnEffect = Fx.neoplasmSplat;
                }};
            }});
        }};
    }
}
