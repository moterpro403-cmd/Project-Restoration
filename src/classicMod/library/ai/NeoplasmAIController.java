package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.math.geom.Vec2;
import arc.util.*;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RUnitTypes;
import classicMod.content.RVars;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.entities.units.AIController;
import mindustry.gen.*;
import mindustry.world.*;

/**
 * Shared 60 FPS threat-aware biological AI controller powered by NeoplasmColonyManager's
 * split Ground/Air death-avoidance grids, sticky multi-depth aerial flanking, wounded retreat,
 * turret breach surging, and local obstacle stuck recovery.
 */
public class NeoplasmAIController extends AIController {
    public static final int
            ROLE_NORMAL = 0,
            ROLE_SPEARHEAD = 1,
            ROLE_ARTILLERY = 2,
            ROLE_BREAKER = 3,
            ROLE_SUPPORT = 4,
            ROLE_INFECTOR = 5,
            ROLE_AIR_STRIKER = 6;

    private static final float[] AIR_FAN_ANGLES = {0f, 28f, -28f, 56f, -56f, 88f, -88f, 120f, -120f};
    private static final float[] GROUND_FAN_ANGLES = {0f, 35f, -35f, 70f, -70f};
    private static final float[] GROUND_WIDE_FAN_ANGLES = {95f, -95f, 125f, -125f};
    protected static final Vec2 rallyTmp = new Vec2();

    public boolean ignore;
    protected float rallyWait = 0f;

    private int cachedRole = -1;
    protected int flankSign = 0;
    protected float flankCommitTimer = 0f;
    protected int strafeSign = 0;
    protected float strafeFlipCd = 0f;
    protected float smoothOrbitSign = 0f;
    protected float smoothAirAngle = 0f;
    protected boolean hasSmoothAirAngle = false;
    protected float smoothAvoidOffset = 0f;
    protected boolean retreating = false;
    protected float stuckCheckX = -1f, stuckCheckY = -1f, stuckSec = 0f, unstickTimer = 0f;

    public int getUnitRole() {
        if (cachedRole >= 0) return cachedRole;
        if (unit == null || unit.type == null) return ROLE_NORMAL;
        String nm = unit.type.name != null ? unit.type.name : "";
        if (nm.equals("restored-mind-pallium")
                || nm.equals("restored-mind-neoplasm-behemoth")
                || nm.equals("restored-mind-abyssal-leviathan")
                || nm.equals("restored-mind-rift-sovereign")
                || nm.equals("restored-mind-ferro-colossus")
                || nm.equals("restored-mind-ferro-archon")
                || nm.equals("restored-mind-infested-conquer")
                || nm.equals("restored-mind-infested-collaris")
                || nm.equals("restored-mind-infested-disrupt")) {
            cachedRole = ROLE_SPEARHEAD;
        } else if (nm.equals("restored-mind-viper-siphon")
                || nm.equals("restored-mind-neoplasm-lancer")
                || nm.equals("restored-mind-plague-colossus")
                || nm.equals("restored-mind-ferro-reaper")
                || nm.equals("restored-mind-ferro-prism")
                || nm.equals("restored-mind-ferro-tachyon")
                || nm.equals("restored-mind-infested-tecta")
                || nm.equals("restored-mind-infested-anthicus")
                || nm.equals("restored-mind-infested-quell")) {
            cachedRole = ROLE_ARTILLERY;
        } else if (nm.equals("restored-mind-vesicle")
                || nm.equals("restored-mind-matte")
                || nm.equals("restored-mind-neoplasm-leech")
                || nm.equals("restored-mind-brood-weaver")
                || nm.equals("restored-mind-spore-scavenger")
                || nm.equals("restored-mind-ferro-drone")
                || nm.equals("restored-mind-ferro-constructor")) {
            cachedRole = ROLE_SUPPORT;
        } else if (nm.equals("restored-mind-spore-infector")
                || nm.equals("restored-mind-ferro-hacker")) {
            cachedRole = ROLE_INFECTOR;
        } else if (nm.equals("restored-mind-flying-neoplasm-squid")
                || nm.equals("restored-mind-kalyx")
                || nm.equals("restored-mind-blight-wasp")
                || nm.equals("restored-mind-spore-matriarch")
                || nm.equals("restored-mind-ferro-mite")
                || nm.equals("restored-mind-ferro-nanobot")
                || nm.equals("restored-mind-ferro-aegis")
                || nm.equals("restored-mind-ferro-overseer")
                || nm.equals("restored-mind-infested-elude")
                || nm.equals("restored-mind-infested-avert")
                || nm.equals("restored-mind-infested-obviate")) {
            cachedRole = ROLE_AIR_STRIKER;
        } else if (nm.equals("restored-mind-carrion-ram")
                || nm.equals("restored-mind-mule")
                || nm.equals("restored-mind-worm")
                || nm.equals("restored-mind-spore-lurker")
                || nm.equals("restored-mind-blight-mite")
                || nm.equals("restored-mind-ferro-volt")
                || nm.equals("restored-mind-ferro-strider")
                || nm.equals("restored-mind-ferro-wraith")
                || nm.equals("restored-mind-ferro-harvester")
                || nm.equals("restored-mind-ferro-disassembler")
                || nm.equals("restored-mind-infested-stell")
                || nm.equals("restored-mind-infested-locus")
                || nm.equals("restored-mind-infested-precept")
                || nm.equals("restored-mind-infested-vanquish")
                || nm.equals("restored-mind-infested-merui")
                || nm.equals("restored-mind-infested-cleroi")) {
            cachedRole = ROLE_BREAKER;
        } else {
            cachedRole = ROLE_NORMAL;
        }
        return cachedRole;
    }

    protected boolean isFerroUnit() {
        return unit != null && unit.type != null && unit.type.name != null
                && unit.type.name.startsWith("restored-mind-ferro-");
    }

    /** Safe full-map search radius that never overflows range*2f or range*range in QuadTree/BlockIndexer. */
    protected float fullMapRange() {
        float w = Vars.world != null ? Vars.world.unitWidth() : 2048f;
        float h = Vars.world != null ? Vars.world.unitHeight() : 2048f;
        return Math.max(1600f, (w + h) * 1.5f);
    }

    protected int ensureStrafeSign() {
        if (strafeSign == 0 && unit != null) {
            strafeSign = ((unit.id >> 1) & 1) == 0 ? 1 : -1;
        }
        return strafeSign != 0 ? strafeSign : 1;
    }

    @Nullable
    public Tile getClosestVent(boolean dontPlaceNearDangerous) {
        Tile best = null;
        float bestScore = Float.MAX_VALUE;
        for (Tile vent : PathfinderExtended.SteamVents) {
            if (vent == null || vent.build instanceof CausticHeart.HeartBuilding) continue;
            if (vent.build != null && vent.build.team == unit.team) continue;
            if (dontPlaceNearDangerous && vent.block() != Blocks.air) continue;

            if (dontPlaceNearDangerous) {
                Building nearbyEnemy = Units.findEnemyTile(this.unit.team, vent.worldx(), vent.worldy(), 80f, b -> !b.dead);
                if (nearbyEnemy != null) continue;
            }

            float dst = this.unit.dst(vent.worldx(), vent.worldy());
            float threat = NeoplasmSettings.globalDeathAvoidance
                    ? NeoplasmColonyManager.getGroundThreat(unit.team, vent)
                    : 0f;
            float score = dst + threat * 64f;
            if (score < bestScore) {
                bestScore = score;
                best = vent;
            }
        }
        return best;
    }

    @Nullable
    public Tile getClosestVent() {
        return getClosestVent(false);
    }

    /**
     * Returns true if this combat unit should stage briefly at the forward colony rally point
     * to form a coordinated pack before surging (auto-releases on Assault/Defend/Adrenal,
     * after timeout, or immediately if any hostile comes within 220px).
     * Ferro-Swarm units also honor explicit MUSTER (SYNC wave staging) and HOLD (player DEFEND doctrine).
     */
    protected boolean shouldRallyAtFront() {
        if (!NeoplasmSettings.coordinatedAssaults) return false;
        int role = getUnitRole();
        if (role == ROLE_SUPPORT
                || unit.type == RUnitTypes.pallium || unit.type == RUnitTypes.behemoth
                || unit.type == RUnitTypes.hydroBomber
                || unit.type == RUnitTypes.blob || unit.type == RUnitTypes.matte) {
            return false;
        }
        NeoplasmColonyManager.ColonyState colSt = NeoplasmColonyManager.get(unit.team);
        String rPhase = (colSt != null && colSt.rallyPhase != null) ? colSt.rallyPhase : "";

        if (isFerroUnit()) {
            // Player DEFEND doctrine ("HOLD"): stay near base/shield rally unless hostiles come within 320px!
            if ("HOLD".equals(rPhase)) {
                if (target != null && unit.within(target, 320f)) return false;
                return NeoplasmColonyManager.getRallyPoint(unit.team, rallyTmp);
            }
            // Stage 3+ SYNC wave muster ("MUSTER"): briefly group at forward Warp Gate before SURGE!
            if ("MUSTER".equals(rPhase) && role != ROLE_SPEARHEAD) {
                if (target != null && unit.within(target, 240f)) return false;
                rallyWait += Time.delta;
                return rallyWait < (60f * 10f) && NeoplasmColonyManager.getRallyPoint(unit.team, rallyTmp);
            }
            rallyWait = 0f;
            return false;
        }

        if (role == ROLE_SPEARHEAD) return false;
        if ("ASSAULT".equals(rPhase) || "DEFEND".equals(rPhase) || NeoplasmColonyManager.isAssaulting(unit.team)) {
            rallyWait = 0f;
            return false;
        }
        if (target != null && unit.within(target, 220f)) {
            return false;
        }
        float maxHold = "MUSTER".equals(rPhase) ? (60f * 22f) : (60f * 14f);
        rallyWait += Time.delta;
        return rallyWait < maxHold && NeoplasmColonyManager.getRallyPoint(unit.team, rallyTmp);
    }

    /**
     * Evaluates whether a damaged high-value or fragile unit should pull back to ColonyState's
     * designated sanctuary (Aegis Gland -> Synapse -> Cardius Heart) with hysteresis.
     */
    protected boolean tryRetreatToSanctuary() {
        if (!NeoplasmSettings.globalDeathAvoidance || this instanceof SuicideBomberAI) {
            retreating = false;
            return false;
        }
        if (isFerroUnit() && !FerroTacticalGrid.canRetreat(unit.team)) {
            retreating = false;
            return false;
        }
        if (unit.maxHealth <= 0f) return false;

        int role = getUnitRole();
        float enterFrac;
        float exitFrac;
        switch (role) {
            case ROLE_SPEARHEAD:
                enterFrac = 0.28f;
                exitFrac = 0.56f;
                break;
            case ROLE_ARTILLERY:
                enterFrac = 0.34f;
                exitFrac = 0.62f;
                break;
            case ROLE_INFECTOR:
                enterFrac = 0.36f;
                exitFrac = 0.64f;
                break;
            case ROLE_SUPPORT:
                enterFrac = 0.48f;
                exitFrac = 0.74f;
                break;
            default:
                retreating = false;
                return false;
        }

        float hpFrac = unit.health / unit.maxHealth;
        if (!retreating) {
            if (hpFrac < enterFrac) retreating = true;
        } else if (hpFrac >= exitFrac) {
            retreating = false;
        }
        if (!retreating) return false;

        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(unit.team);
        if (state == null || state.sanctX < 0f || state.sanctY < 0f) return false;
        if (unit.within(state.sanctX, state.sanctY, 44f)) {
            if (unit.isFlying()) {
                unit.movePref(vec.setZero());
            }
            return true;
        }

        if (unit.isFlying()) {
            routeAirTo(state.sanctX, state.sanctY, 56f, 1.0f);
        } else if (!moveTowardGroundSafe(state.sanctX, state.sanctY, 1.0f, true)) {
            pathfind(PathfinderCustom.fieldCore);
        }
        return true;
    }

    /** Surges ground breakers & spearheads toward freshly opened enemy turret breaches. */
    protected boolean tryPushBreach() {
        if (unit.isFlying() || !NeoplasmSettings.globalDeathAvoidance) return false;
        int role = getUnitRole();
        if (role != ROLE_SPEARHEAD && role != ROLE_BREAKER) return false;
        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(unit.team);
        if (state == null || state.breachExpire <= Time.time || state.breachX < 0f) return false;

        float dst = unit.dst(state.breachX, state.breachY);
        if (dst <= 280f && dst > 36f) {
            return moveTowardGroundSafe(state.breachX, state.breachY, 1.0f, false);
        }
        return false;
    }

    /**
     * Smooth agility-matched aerial heading filter: banks naturally into turns instead of
     * snapping instantaneously across discrete angles, with subtle cornering throttle control.
     */
    protected void steerAirHeading(float desiredAngle, float targetSpeed) {
        if (!hasSmoothAirAngle) {
            smoothAirAngle = unit.vel.len2() > 0.04f ? unit.vel.angle() : unit.rotation;
            hasSmoothAirAngle = true;
        }
        float rotSpd = (unit.type != null && unit.type.rotateSpeed > 0f) ? unit.type.rotateSpeed : 3.2f;
        float maxTurn = Mathf.clamp(rotSpd * 1.45f, 2.2f, 6.8f);
        smoothAirAngle = Angles.moveToward(smoothAirAngle, desiredAngle, maxTurn * Time.delta);

        float turnErr = Angles.angleDist(smoothAirAngle, desiredAngle);
        float cornerSlow = 1f - Mathf.clamp((turnErr - 35f) / 145f, 0f, 0.28f);
        unit.movePref(vec.trns(smoothAirAngle, targetSpeed * cornerSlow));
    }

    /**
     * Multi-probe threat-aware aerial steering with coarse flank waypoints, 3-depth smooth lookahead,
     * continuous threat deflection easing, and sticky flank commitment hysteresis.
     */
    public void routeAir() {
        if (target == null) return;
        int role = getUnitRole();
        if (!ignore && (role == ROLE_AIR_STRIKER || role == ROLE_INFECTOR)
                && NeoplasmSettings.globalDeathAvoidance
                && !NeoplasmColonyManager.isAdrenalActive(unit.team)) {
            NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(unit.team);
            if (state != null && state.airFlankActive && state.airFlankX >= 0f
                    && unit.dst(target) > 220f
                    && !unit.within(state.airFlankX, state.airFlankY, 72f)
                    && unit.dst(state.airFlankEnemyX, state.airFlankEnemyY) > 190f) {
                routeAirTo(state.airFlankX, state.airFlankY, 0f, 1.0f);
                return;
            }
        }
        routeAirTo(target.getX(), target.getY(), 0f, 1.0f);
    }

    public void routeAirTo(float destX, float destY) {
        routeAirTo(destX, destY, 0f, 1.0f);
    }

    public void routeAirTo(float destX, float destY, float arriveRad, float speedScale) {
        if (flankSign == 0 && unit != null) {
            flankSign = (unit.id & 1) == 0 ? 1 : -1;
        }
        flankCommitTimer = Math.max(0f, flankCommitTimer - Time.delta);

        float directAngle = unit.angleTo(destX, destY);
        float dist = unit.dst(destX, destY);

        float effSpeedScale = speedScale;
        if (arriveRad > 0f && dist < arriveRad) {
            if (dist < 6f) {
                smoothAvoidOffset = Mathf.lerpDelta(smoothAvoidOffset, 0f, 0.12f);
                unit.movePref(vec.setZero());
                return;
            }
            effSpeedScale *= Mathf.clamp(dist / arriveRad, 0.14f, 1.0f);
        }

        float targetAvoid = 0f;
        int role = getUnitRole();
        boolean adrenal = NeoplasmColonyManager.isAdrenalActive(unit.team);
        if (!ignore && NeoplasmSettings.globalDeathAvoidance && dist >= 56f) {
            float threatScale;
            if (role == ROLE_SUPPORT) {
                threatScale = 1.85f;
            } else if (role == ROLE_INFECTOR) {
                threatScale = adrenal ? 0.70f : 1.35f;
            } else if (role == ROLE_SPEARHEAD) {
                threatScale = adrenal ? 0.15f : 0.45f;
            } else {
                threatScale = adrenal ? 0.55f : 1.10f;
            }

            float nearProbe = Math.min(52f, dist * 0.42f);
            float midProbe = Math.min(128f, dist * 0.72f);
            float farProbe = Math.min(208f, dist * 0.92f);

            float directScore = scoreAirRay(directAngle, nearProbe, midProbe, farProbe, threatScale);
            if (directScore >= 0.45f) {
                float bestScore = directScore;
                float bestOffset = 0f;
                for (float offset : AIR_FAN_ANGLES) {
                    if (offset == 0f) continue;
                    float candAngle = directAngle + offset;
                    float rayRisk = scoreAirRay(candAngle, nearProbe, midProbe, farProbe, threatScale);
                    float sideSwitchPenalty = (flankCommitTimer > 0f && (offset > 0f ? 1 : -1) != flankSign) ? 7.5f : 0f;
                    float score = rayRisk + Math.abs(offset) * 0.085f + sideSwitchPenalty;
                    if (score < bestScore) {
                        bestScore = score;
                        bestOffset = offset;
                    }
                }
                if (bestOffset != 0f && bestScore < directScore - 1.2f) {
                    flankSign = bestOffset > 0f ? 1 : -1;
                    flankCommitTimer = 110f;
                }
                // Scale angular deflection gently by threat severity so mild AA creates soft arcs, not snaps
                float severity = Mathf.clamp((directScore - 0.35f) / 2.2f, 0.20f, 1.0f);
                targetAvoid = bestOffset * severity;
            }
        }

        smoothAvoidOffset = Mathf.lerpDelta(smoothAvoidOffset, targetAvoid, 0.085f);
        steerAirHeading(directAngle + smoothAvoidOffset, unit.speed() * effSpeedScale);
    }

    private float scoreAirRay(float angleDeg, float nearProbe, float midProbe, float farProbe, float threatScale) {
        float cos = Angles.trnsx(angleDeg, 1f);
        float sin = Angles.trnsy(angleDeg, 1f);
        float x1 = unit.x + cos * nearProbe, y1 = unit.y + sin * nearProbe;
        float x2 = unit.x + cos * midProbe, y2 = unit.y + sin * midProbe;
        float x3 = unit.x + cos * farProbe, y3 = unit.y + sin * farProbe;

        float edgePenalty = 0f;
        float worldW = Vars.world.unitWidth();
        float worldH = Vars.world.unitHeight();
        if (x1 < 16f || y1 < 16f || x1 > worldW - 16f || y1 > worldH - 16f
                || x2 < 16f || y2 < 16f || x2 > worldW - 16f || y2 > worldH - 16f) {
            edgePenalty = 25f;
        }

        float t1 = sampleAirThreatAt(x1, y1);
        float t2 = sampleAirThreatAt(x2, y2);
        float t3 = sampleAirThreatAt(x3, y3);
        return (t1 * 1.6f + t2 * 1.1f + t3 * 0.65f) * 8.5f * threatScale + edgePenalty;
    }

    protected float sampleAirThreatAt(float wx, float wy) {
        if (isFerroUnit()) {
            return FerroTacticalGrid.sampleAirRisk(unit.team, wx, wy);
        }
        return NeoplasmColonyManager.sampleAirThreatSmooth(unit.team, wx, wy);
    }

    protected float sampleGroundThreatAt(float wx, float wy) {
        if (isFerroUnit()) {
            return FerroTacticalGrid.sampleGroundRisk(unit.team, wx, wy);
        }
        return NeoplasmColonyManager.sampleGroundThreatSmooth(unit.team, wx, wy);
    }

    /** Obstacle- & threat-aware ground steering raycast (avoids solid walls, deep water, and damaging floors). */
    protected boolean moveTowardGroundSafe(float destX, float destY, float speedScale, boolean avoidThreat) {
        Tile curTile = unit.tileOn();
        float baseAng = unit.angleTo(destX, destY);
        int role = getUnitRole();
        float threatMult = !avoidThreat ? 0f : (role == ROLE_SPEARHEAD ? 0.5f : (role == ROLE_SUPPORT ? 5.0f : 2.2f));

        float bestScore = Float.MAX_VALUE;
        float bestAng = baseAng;
        boolean found = false;

        for (float offset : GROUND_FAN_ANGLES) {
            float candAng = baseAng + offset;
            float cos = Angles.trnsx(candAng, 1f);
            float sin = Angles.trnsy(candAng, 1f);
            if (!isGroundPointPassable(unit.x + cos * 12f, unit.y + sin * 12f, curTile)
                    || !isGroundPointPassable(unit.x + cos * 22f, unit.y + sin * 22f, curTile)) {
                continue;
            }
            float thr = threatMult > 0f ? sampleGroundThreatAt(unit.x + cos * 22f, unit.y + sin * 22f) * threatMult : 0f;
            float score = Math.abs(offset) * 0.08f + thr;
            if (score < bestScore) {
                bestScore = score;
                bestAng = candAng;
                found = true;
            }
        }

        // Wide obstacle detour fan when blocked straight ahead by walls/cliffs
        if (!found) {
            int prefSign = ensureStrafeSign();
            for (float offset : GROUND_WIDE_FAN_ANGLES) {
                float candAng = baseAng + offset * prefSign;
                float cos = Angles.trnsx(candAng, 1f);
                float sin = Angles.trnsy(candAng, 1f);
                if (!isGroundPointPassable(unit.x + cos * 12f, unit.y + sin * 12f, curTile)) {
                    continue;
                }
                bestAng = candAng;
                found = true;
                break;
            }
        }

        if (!found) return false;
        unit.movePref(vec.trns(bestAng, unit.speed() * speedScale));
        return true;
    }

    protected boolean isGroundPointPassable(float wx, float wy, @Nullable Tile curTile) {
        if (unit.isFlying()) return true;
        int tx = Mathf.floor(wx / Vars.tilesize);
        int ty = Mathf.floor(wy / Vars.tilesize);
        if (tx < 1 || ty < 1 || tx >= Vars.world.width() - 1 || ty >= Vars.world.height() - 1) return false;
        Tile t = Vars.world.tile(tx, ty);
        if (t == null || !unit.canPass(tx, ty)) return false;
        return !t.dangerous() || (curTile != null && curTile.dangerous());
    }

    /**
     * Global + local threat-aware ground pathing.
     * Biological Neoplasm uses PathfinderCustom (baked with NeoplasmColonyManager's organic death heatmap);
     * Ferro-Swarm uses clean vanilla Pathfinder + its own independent FerroTacticalGrid kill-zone routing.
     * @return true if a valid flowfield step moved the unit, false when no core/spawner path exists.
     */
    protected boolean tryPathfind(int pathTarget) {
        Tile tile = this.unit.tileOn();
        if (tile == null) return false;

        int costType = this.unit.type.flowfieldPathType;
        Tile bestTile = null;
        boolean ferro = isFerroUnit();

        if (!ferro && RVars.pathfinderCustom != null) {
            PathfinderCustom.Flowfield field = RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget);
            if (field != null) {
                boolean avoid = NeoplasmSettings.globalDeathAvoidance && !NeoplasmColonyManager.isAdrenalActive(unit.team);
                bestTile = selectThreatAwareStep(tile, field, avoid);
            }
        }

        // Ferro-Swarm clean pathfinding (vanilla Pathfinder + independent FerroTacticalGrid avoidance)
        // and fallback for Neoplasm if custom flowfield hasn't initialized.
        if ((bestTile == null || bestTile == tile) && Vars.pathfinder != null) {
            Pathfinder.Flowfield vf = Vars.pathfinder.getField(this.unit.team, costType, Pathfinder.fieldCore);
            if (vf != null) {
                bestTile = Vars.pathfinder.getTargetTile(tile, vf);
            }
            if ((bestTile == null || bestTile == tile) && costType != Pathfinder.costLegs) {
                Pathfinder.Flowfield lf = Vars.pathfinder.getField(this.unit.team, Pathfinder.costLegs, Pathfinder.fieldCore);
                if (lf != null) {
                    bestTile = Vars.pathfinder.getTargetTile(tile, lf);
                }
            }
            if (ferro && bestTile != null && bestTile != tile && NeoplasmSettings.globalDeathAvoidance) {
                bestTile = selectFerroTacticalStep(tile, bestTile);
            }
        }

        if (bestTile != null && bestTile != tile) {
            if (costType != PathfinderCustom.costNaval || bestTile.floor().isLiquid) {
                this.unit.movePref(vec.trns(
                        this.unit.angleTo(bestTile.worldx(), bestTile.worldy()),
                        this.unit.speed()
                ));
                return true;
            }
        }
        return false;
    }

    /** Independent Ferro-Swarm local kill-zone sidestep using ONLY FerroTacticalGrid (never Neoplasm's heatmap). */
    @Nullable
    protected Tile selectFerroTacticalStep(Tile tile, Tile direct) {
        int role = getUnitRole();
        if (role == ROLE_SPEARHEAD) return direct;
        float directRisk = FerroTacticalGrid.getGroundRisk(unit.team, direct);
        if (directRisk < 1.0f) return direct;

        float dirAngle = Angles.angle(tile.x, tile.y, direct.x, direct.y);
        float roleMult = (role == ROLE_SUPPORT) ? 6.5f : 3.2f;
        Tile best = direct;
        float bestScore = directRisk * roleMult;

        for (Point2 p : Geometry.d8) {
            Tile other = Vars.world.tile(tile.x + p.x, tile.y + p.y);
            if (other == null || other == direct) continue;
            if (!unit.canPass(other.x, other.y)) continue;
            if (other.dangerous() && !tile.dangerous()) continue;
            if (p.x != 0 && p.y != 0
                    && (!unit.canPass(tile.x + p.x, tile.y) || !unit.canPass(tile.x, tile.y + p.y))) {
                continue;
            }
            float candAng = Angles.angle(tile.x, tile.y, other.x, other.y);
            float angDiff = Angles.angleDist(dirAngle, candAng);
            if (angDiff > 95f) continue; // Only forward or lateral flanking steps, never reverse
            float risk = FerroTacticalGrid.getGroundRisk(unit.team, other);
            float score = risk * roleMult + (angDiff / 45f) * 1.15f;
            if (score < bestScore) {
                bestScore = score;
                best = other;
            }
        }
        return best;
    }

    @Override
    public void pathfind(int pathTarget) {
        tryPathfind(pathTarget);
    }

    @Nullable
    protected Tile selectThreatAwareStep(Tile tile, PathfinderCustom.Flowfield field, boolean avoidThreat) {
        Tile direct = RVars.pathfinderCustom.getTargetTile(tile, field, true);
        if (!avoidThreat || direct == null || direct == tile) return direct;

        int role = getUnitRole();
        if (role == ROLE_SPEARHEAD) return direct;

        float directThreat = NeoplasmColonyManager.getGroundThreat(unit.team, direct);
        if (directThreat < 1.0f) return direct;

        int selfWeight = field.weightAt(tile);
        if (selfWeight < 0) return direct;

        float roleMult = (role == ROLE_SUPPORT) ? 9.0f : 3.5f;
        Tile best = direct;
        float bestScore = Float.MAX_VALUE;

        for (Point2 p : Geometry.d8) {
            Tile other = Vars.world.tile(tile.x + p.x, tile.y + p.y);
            if (other == null) continue;
            if (!unit.canPass(other.x, other.y)) continue;
            if (other.dangerous() && !tile.dangerous()) continue;
            if (p.x != 0 && p.y != 0
                    && (!unit.canPass(tile.x + p.x, tile.y) || !unit.canPass(tile.x, tile.y + p.y))) {
                continue;
            }

            int w = field.weightAt(other);
            // Strictly require forward/lateral progress so local sidestepping NEVER oscillates backwards!
            if (w < 0 || w > selfWeight) continue;

            float t = NeoplasmColonyManager.getGroundThreat(unit.team, other);
            float score = w + t * roleMult;
            if (score < bestScore) {
                bestScore = score;
                best = other;
            }
        }
        return best;
    }

    /** Native 60 FPS corner/edge stuck recovery for ground combat units. */
    protected void tickGroundStuckRecovery() {
        if (unit.isFlying() || unit.isShooting()) {
            stuckSec = 0f;
            unstickTimer = 0f;
            stuckCheckX = unit.x;
            stuckCheckY = unit.y;
            return;
        }
        float dtSec = Time.delta / 60f;
        if (unstickTimer > 0f) {
            unstickTimer -= dtSec;
            float baseAng = target != null ? unit.angleTo(target) : unit.rotation;
            float jukeAng = baseAng + ensureStrafeSign() * 72f;
            unit.movePref(vec.trns(jukeAng, unit.speed()));
            return;
        }
        if (stuckCheckX < 0f) {
            stuckCheckX = unit.x;
            stuckCheckY = unit.y;
            return;
        }
        stuckSec += dtSec;
        if (stuckSec >= 1.4f) {
            if (unit.within(stuckCheckX, stuckCheckY, 8f)) {
                strafeSign = -ensureStrafeSign();
                unstickTimer = 0.6f;
            }
            stuckCheckX = unit.x;
            stuckCheckY = unit.y;
            stuckSec = 0f;
        }
    }
}
