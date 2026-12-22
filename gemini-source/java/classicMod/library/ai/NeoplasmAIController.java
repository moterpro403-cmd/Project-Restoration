/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.Angles
 *  arc.math.Mathf
 *  arc.math.geom.Geometry
 *  arc.math.geom.Point2
 *  arc.math.geom.Position
 *  arc.math.geom.Vec2
 *  arc.util.Nullable
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.ai.Pathfinder$Flowfield
 *  mindustry.content.Blocks
 *  mindustry.entities.Units
 *  mindustry.entities.units.AIController
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.world.Tile
 */
package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.math.geom.Position;
import arc.math.geom.Vec2;
import arc.util.Nullable;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RUnitTypes;
import classicMod.content.RVars;
import classicMod.library.ai.FerroTacticalGrid;
import classicMod.library.ai.PathfinderCustom;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.ai.SuicideBomberAI;
import classicMod.library.blocks.neoplasiaBlocks.CausticHeart;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.ai.Pathfinder;
import mindustry.content.Blocks;
import mindustry.entities.Units;
import mindustry.entities.units.AIController;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.world.Tile;

public class NeoplasmAIController
extends AIController {
    public static final int ROLE_NORMAL = 0;
    public static final int ROLE_SPEARHEAD = 1;
    public static final int ROLE_ARTILLERY = 2;
    public static final int ROLE_BREAKER = 3;
    public static final int ROLE_SUPPORT = 4;
    public static final int ROLE_INFECTOR = 5;
    public static final int ROLE_AIR_STRIKER = 6;
    private static final float[] AIR_FAN_ANGLES = new float[]{0.0f, 28.0f, -28.0f, 56.0f, -56.0f, 88.0f, -88.0f, 120.0f, -120.0f};
    private static final float[] GROUND_FAN_ANGLES = new float[]{0.0f, 35.0f, -35.0f, 70.0f, -70.0f};
    private static final float[] GROUND_WIDE_FAN_ANGLES = new float[]{95.0f, -95.0f, 125.0f, -125.0f};
    protected static final Vec2 rallyTmp = new Vec2();
    public boolean ignore;
    protected float rallyWait = 0.0f;
    private int cachedRole = -1;
    protected int flankSign = 0;
    protected float flankCommitTimer = 0.0f;
    protected int strafeSign = 0;
    protected float strafeFlipCd = 0.0f;
    protected float smoothOrbitSign = 0.0f;
    protected float smoothAirAngle = 0.0f;
    protected boolean hasSmoothAirAngle = false;
    protected float smoothAvoidOffset = 0.0f;
    protected boolean retreating = false;
    protected float stuckCheckX = -1.0f;
    protected float stuckCheckY = -1.0f;
    protected float stuckSec = 0.0f;
    protected float unstickTimer = 0.0f;

    public int getUnitRole() {
        String nm;
        if (this.cachedRole >= 0) {
            return this.cachedRole;
        }
        if (this.unit == null || this.unit.type == null) {
            return 0;
        }
        String string = nm = this.unit.type.name != null ? this.unit.type.name : "";
        this.cachedRole = nm.equals("restored-mind-pallium") || nm.equals("restored-mind-neoplasm-behemoth") || nm.equals("restored-mind-abyssal-leviathan") || nm.equals("restored-mind-rift-sovereign") || nm.equals("restored-mind-ferro-colossus") || nm.equals("restored-mind-ferro-archon") || nm.equals("restored-mind-infested-conquer") || nm.equals("restored-mind-infested-collaris") || nm.equals("restored-mind-infested-disrupt") ? 1 : (nm.equals("restored-mind-viper-siphon") || nm.equals("restored-mind-neoplasm-lancer") || nm.equals("restored-mind-plague-colossus") || nm.equals("restored-mind-ferro-reaper") || nm.equals("restored-mind-ferro-prism") || nm.equals("restored-mind-ferro-tachyon") || nm.equals("restored-mind-infested-tecta") || nm.equals("restored-mind-infested-anthicus") || nm.equals("restored-mind-infested-quell") ? 2 : (nm.equals("restored-mind-vesicle") || nm.equals("restored-mind-matte") || nm.equals("restored-mind-neoplasm-leech") || nm.equals("restored-mind-brood-weaver") || nm.equals("restored-mind-spore-scavenger") || nm.equals("restored-mind-ferro-drone") || nm.equals("restored-mind-ferro-constructor") ? 4 : (nm.equals("restored-mind-spore-infector") || nm.equals("restored-mind-ferro-hacker") ? 5 : (nm.equals("restored-mind-flying-neoplasm-squid") || nm.equals("restored-mind-kalyx") || nm.equals("restored-mind-blight-wasp") || nm.equals("restored-mind-spore-matriarch") || nm.equals("restored-mind-ferro-mite") || nm.equals("restored-mind-ferro-nanobot") || nm.equals("restored-mind-ferro-aegis") || nm.equals("restored-mind-ferro-overseer") || nm.equals("restored-mind-infested-elude") || nm.equals("restored-mind-infested-avert") || nm.equals("restored-mind-infested-obviate") ? 6 : (nm.equals("restored-mind-carrion-ram") || nm.equals("restored-mind-mule") || nm.equals("restored-mind-worm") || nm.equals("restored-mind-spore-lurker") || nm.equals("restored-mind-blight-mite") || nm.equals("restored-mind-ferro-volt") || nm.equals("restored-mind-ferro-strider") || nm.equals("restored-mind-ferro-wraith") || nm.equals("restored-mind-ferro-harvester") || nm.equals("restored-mind-ferro-disassembler") || nm.equals("restored-mind-infested-stell") || nm.equals("restored-mind-infested-locus") || nm.equals("restored-mind-infested-precept") || nm.equals("restored-mind-infested-vanquish") || nm.equals("restored-mind-infested-merui") || nm.equals("restored-mind-infested-cleroi") ? 3 : 0)))));
        return this.cachedRole;
    }

    protected boolean isFerroUnit() {
        return this.unit != null && this.unit.type != null && this.unit.type.name != null && this.unit.type.name.startsWith("restored-mind-ferro-");
    }

    protected float fullMapRange() {
        float w = Vars.world != null ? (float)Vars.world.unitWidth() : 2048.0f;
        float h = Vars.world != null ? (float)Vars.world.unitHeight() : 2048.0f;
        return Math.max(1600.0f, (w + h) * 1.5f);
    }

    protected int ensureStrafeSign() {
        if (this.strafeSign == 0 && this.unit != null) {
            this.strafeSign = (this.unit.id >> 1 & 1) == 0 ? 1 : -1;
        }
        return this.strafeSign != 0 ? this.strafeSign : 1;
    }

    @Nullable
    public Tile getClosestVent(boolean dontPlaceNearDangerous) {
        Tile best = null;
        float bestScore = Float.MAX_VALUE;
        for (Tile vent : PathfinderExtended.SteamVents) {
            Building nearbyEnemy;
            if (vent == null || vent.build instanceof CausticHeart.HeartBuilding || vent.build != null && vent.build.team == this.unit.team || dontPlaceNearDangerous && vent.block() != Blocks.air || dontPlaceNearDangerous && (nearbyEnemy = Units.findEnemyTile((Team)this.unit.team, (float)vent.worldx(), (float)vent.worldy(), (float)80.0f, b -> !b.dead)) != null) continue;
            float dst = this.unit.dst(vent.worldx(), vent.worldy());
            float f = NeoplasmSettings.globalDeathAvoidance ? NeoplasmColonyManager.getGroundThreat(this.unit.team, vent) : 0.0f;
            float threat = f;
            float score = dst + threat * 64.0f;
            if (!(score < bestScore)) continue;
            bestScore = score;
            best = vent;
        }
        return best;
    }

    @Nullable
    public Tile getClosestVent() {
        return this.getClosestVent(false);
    }

    protected boolean shouldRallyAtFront() {
        String rPhase;
        if (!NeoplasmSettings.coordinatedAssaults) {
            return false;
        }
        int role = this.getUnitRole();
        if (role == 4 || this.unit.type == RUnitTypes.pallium || this.unit.type == RUnitTypes.behemoth || this.unit.type == RUnitTypes.hydroBomber || this.unit.type == RUnitTypes.blob || this.unit.type == RUnitTypes.matte) {
            return false;
        }
        NeoplasmColonyManager.ColonyState colSt = NeoplasmColonyManager.get(this.unit.team);
        String string = rPhase = colSt != null && colSt.rallyPhase != null ? colSt.rallyPhase : "";
        if (this.isFerroUnit()) {
            if ("HOLD".equals(rPhase)) {
                if (this.target != null && this.unit.within((Position)this.target, 320.0f)) {
                    return false;
                }
                return NeoplasmColonyManager.getRallyPoint(this.unit.team, rallyTmp);
            }
            if ("MUSTER".equals(rPhase) && role != 1) {
                if (this.target != null && this.unit.within((Position)this.target, 240.0f)) {
                    return false;
                }
                this.rallyWait += Time.delta;
                return this.rallyWait < 600.0f && NeoplasmColonyManager.getRallyPoint(this.unit.team, rallyTmp);
            }
            this.rallyWait = 0.0f;
            return false;
        }
        if (role == 1) {
            return false;
        }
        if ("ASSAULT".equals(rPhase) || "DEFEND".equals(rPhase) || NeoplasmColonyManager.isAssaulting(this.unit.team)) {
            this.rallyWait = 0.0f;
            return false;
        }
        if (this.target != null && this.unit.within((Position)this.target, 220.0f)) {
            return false;
        }
        float maxHold = "MUSTER".equals(rPhase) ? 1320.0f : 840.0f;
        this.rallyWait += Time.delta;
        return this.rallyWait < maxHold && NeoplasmColonyManager.getRallyPoint(this.unit.team, rallyTmp);
    }

    protected boolean tryRetreatToSanctuary() {
        float exitFrac;
        float enterFrac;
        if (!NeoplasmSettings.globalDeathAvoidance || this instanceof SuicideBomberAI) {
            this.retreating = false;
            return false;
        }
        if (this.isFerroUnit() && !FerroTacticalGrid.canRetreat(this.unit.team)) {
            this.retreating = false;
            return false;
        }
        if (this.unit.maxHealth <= 0.0f) {
            return false;
        }
        int role = this.getUnitRole();
        switch (role) {
            case 1: {
                enterFrac = 0.28f;
                exitFrac = 0.56f;
                break;
            }
            case 2: {
                enterFrac = 0.34f;
                exitFrac = 0.62f;
                break;
            }
            case 5: {
                enterFrac = 0.36f;
                exitFrac = 0.64f;
                break;
            }
            case 4: {
                enterFrac = 0.48f;
                exitFrac = 0.74f;
                break;
            }
            default: {
                this.retreating = false;
                return false;
            }
        }
        float hpFrac = this.unit.health / this.unit.maxHealth;
        if (!this.retreating) {
            if (hpFrac < enterFrac) {
                this.retreating = true;
            }
        } else if (hpFrac >= exitFrac) {
            this.retreating = false;
        }
        if (!this.retreating) {
            return false;
        }
        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.unit.team);
        if (state == null || state.sanctX < 0.0f || state.sanctY < 0.0f) {
            return false;
        }
        if (this.unit.within(state.sanctX, state.sanctY, 44.0f)) {
            if (this.unit.isFlying()) {
                this.unit.movePref(vec.setZero());
            }
            return true;
        }
        if (this.unit.isFlying()) {
            this.routeAirTo(state.sanctX, state.sanctY, 56.0f, 1.0f);
        } else if (!this.moveTowardGroundSafe(state.sanctX, state.sanctY, 1.0f, true)) {
            this.pathfind(0);
        }
        return true;
    }

    protected boolean tryPushBreach() {
        if (this.unit.isFlying() || !NeoplasmSettings.globalDeathAvoidance) {
            return false;
        }
        int role = this.getUnitRole();
        if (role != 1 && role != 3) {
            return false;
        }
        NeoplasmColonyManager.ColonyState state = NeoplasmColonyManager.get(this.unit.team);
        if (state == null || state.breachExpire <= Time.time || state.breachX < 0.0f) {
            return false;
        }
        float dst = this.unit.dst(state.breachX, state.breachY);
        if (dst <= 280.0f && dst > 36.0f) {
            return this.moveTowardGroundSafe(state.breachX, state.breachY, 1.0f, false);
        }
        return false;
    }

    protected void steerAirHeading(float desiredAngle, float targetSpeed) {
        if (!this.hasSmoothAirAngle) {
            this.smoothAirAngle = this.unit.vel.len2() > 0.04f ? this.unit.vel.angle() : this.unit.rotation;
            this.hasSmoothAirAngle = true;
        }
        float rotSpd = this.unit.type != null && this.unit.type.rotateSpeed > 0.0f ? this.unit.type.rotateSpeed : 3.2f;
        float maxTurn = Mathf.clamp((float)(rotSpd * 1.45f), (float)2.2f, (float)6.8f);
        this.smoothAirAngle = Angles.moveToward((float)this.smoothAirAngle, (float)desiredAngle, (float)(maxTurn * Time.delta));
        float turnErr = Angles.angleDist((float)this.smoothAirAngle, (float)desiredAngle);
        float cornerSlow = 1.0f - Mathf.clamp((float)((turnErr - 35.0f) / 145.0f), (float)0.0f, (float)0.28f);
        this.unit.movePref(vec.trns(this.smoothAirAngle, targetSpeed * cornerSlow));
    }

    public void routeAir() {
        NeoplasmColonyManager.ColonyState state;
        if (this.target == null) {
            return;
        }
        int role = this.getUnitRole();
        if (!this.ignore && (role == 6 || role == 5) && NeoplasmSettings.globalDeathAvoidance && !NeoplasmColonyManager.isAdrenalActive(this.unit.team) && (state = NeoplasmColonyManager.get(this.unit.team)) != null && state.airFlankActive && state.airFlankX >= 0.0f && this.unit.dst((Position)this.target) > 220.0f && !this.unit.within(state.airFlankX, state.airFlankY, 72.0f) && this.unit.dst(state.airFlankEnemyX, state.airFlankEnemyY) > 190.0f) {
            this.routeAirTo(state.airFlankX, state.airFlankY, 0.0f, 1.0f);
            return;
        }
        this.routeAirTo(this.target.getX(), this.target.getY(), 0.0f, 1.0f);
    }

    public void routeAirTo(float destX, float destY) {
        this.routeAirTo(destX, destY, 0.0f, 1.0f);
    }

    public void routeAirTo(float destX, float destY, float arriveRad, float speedScale) {
        if (this.flankSign == 0 && this.unit != null) {
            this.flankSign = (this.unit.id & 1) == 0 ? 1 : -1;
        }
        this.flankCommitTimer = Math.max(0.0f, this.flankCommitTimer - Time.delta);
        float directAngle = this.unit.angleTo(destX, destY);
        float dist = this.unit.dst(destX, destY);
        float effSpeedScale = speedScale;
        if (arriveRad > 0.0f && dist < arriveRad) {
            if (dist < 6.0f) {
                this.smoothAvoidOffset = Mathf.lerpDelta((float)this.smoothAvoidOffset, (float)0.0f, (float)0.12f);
                this.unit.movePref(vec.setZero());
                return;
            }
            effSpeedScale *= Mathf.clamp((float)(dist / arriveRad), (float)0.14f, (float)1.0f);
        }
        float targetAvoid = 0.0f;
        int role = this.getUnitRole();
        boolean adrenal = NeoplasmColonyManager.isAdrenalActive(this.unit.team);
        if (!this.ignore && NeoplasmSettings.globalDeathAvoidance && dist >= 56.0f) {
            float farProbe;
            float midProbe;
            float threatScale = role == 4 ? 1.85f : (role == 5 ? (adrenal ? 0.7f : 1.35f) : (role == 1 ? (adrenal ? 0.15f : 0.45f) : (adrenal ? 0.55f : 1.1f)));
            float nearProbe = Math.min(52.0f, dist * 0.42f);
            float directScore = this.scoreAirRay(directAngle, nearProbe, midProbe = Math.min(128.0f, dist * 0.72f), farProbe = Math.min(208.0f, dist * 0.92f), threatScale);
            if (directScore >= 0.45f) {
                float bestScore = directScore;
                float bestOffset = 0.0f;
                for (float offset : AIR_FAN_ANGLES) {
                    if (offset == 0.0f) continue;
                    float candAngle = directAngle + offset;
                    float rayRisk = this.scoreAirRay(candAngle, nearProbe, midProbe, farProbe, threatScale);
                    float sideSwitchPenalty = this.flankCommitTimer > 0.0f && (offset > 0.0f ? 1 : -1) != this.flankSign ? 7.5f : 0.0f;
                    float score = rayRisk + Math.abs(offset) * 0.085f + sideSwitchPenalty;
                    if (!(score < bestScore)) continue;
                    bestScore = score;
                    bestOffset = offset;
                }
                if (bestOffset != 0.0f && bestScore < directScore - 1.2f) {
                    this.flankSign = bestOffset > 0.0f ? 1 : -1;
                    this.flankCommitTimer = 110.0f;
                }
                float severity = Mathf.clamp((float)((directScore - 0.35f) / 2.2f), (float)0.2f, (float)1.0f);
                targetAvoid = bestOffset * severity;
            }
        }
        this.smoothAvoidOffset = Mathf.lerpDelta((float)this.smoothAvoidOffset, (float)targetAvoid, (float)0.085f);
        this.steerAirHeading(directAngle + this.smoothAvoidOffset, this.unit.speed() * effSpeedScale);
    }

    private float scoreAirRay(float angleDeg, float nearProbe, float midProbe, float farProbe, float threatScale) {
        float cos = Angles.trnsx((float)angleDeg, (float)1.0f);
        float sin = Angles.trnsy((float)angleDeg, (float)1.0f);
        float x1 = this.unit.x + cos * nearProbe;
        float y1 = this.unit.y + sin * nearProbe;
        float x2 = this.unit.x + cos * midProbe;
        float y2 = this.unit.y + sin * midProbe;
        float x3 = this.unit.x + cos * farProbe;
        float y3 = this.unit.y + sin * farProbe;
        float edgePenalty = 0.0f;
        float worldW = Vars.world.unitWidth();
        float worldH = Vars.world.unitHeight();
        if (x1 < 16.0f || y1 < 16.0f || x1 > worldW - 16.0f || y1 > worldH - 16.0f || x2 < 16.0f || y2 < 16.0f || x2 > worldW - 16.0f || y2 > worldH - 16.0f) {
            edgePenalty = 25.0f;
        }
        float t1 = this.sampleAirThreatAt(x1, y1);
        float t2 = this.sampleAirThreatAt(x2, y2);
        float t3 = this.sampleAirThreatAt(x3, y3);
        return (t1 * 1.6f + t2 * 1.1f + t3 * 0.65f) * 8.5f * threatScale + edgePenalty;
    }

    protected float sampleAirThreatAt(float wx, float wy) {
        if (this.isFerroUnit()) {
            return FerroTacticalGrid.sampleAirRisk(this.unit.team, wx, wy);
        }
        return NeoplasmColonyManager.sampleAirThreatSmooth(this.unit.team, wx, wy);
    }

    protected float sampleGroundThreatAt(float wx, float wy) {
        if (this.isFerroUnit()) {
            return FerroTacticalGrid.sampleGroundRisk(this.unit.team, wx, wy);
        }
        return NeoplasmColonyManager.sampleGroundThreatSmooth(this.unit.team, wx, wy);
    }

    protected boolean moveTowardGroundSafe(float destX, float destY, float speedScale, boolean avoidThreat) {
        Tile curTile = this.unit.tileOn();
        float baseAng = this.unit.angleTo(destX, destY);
        int role = this.getUnitRole();
        float threatMult = !avoidThreat ? 0.0f : (role == 1 ? 0.5f : (role == 4 ? 5.0f : 2.2f));
        float bestScore = Float.MAX_VALUE;
        float bestAng = baseAng;
        boolean found = false;
        for (float offset : GROUND_FAN_ANGLES) {
            float sin;
            float candAng = baseAng + offset;
            float cos = Angles.trnsx((float)candAng, (float)1.0f);
            if (!this.isGroundPointPassable(this.unit.x + cos * 12.0f, this.unit.y + (sin = Angles.trnsy((float)candAng, (float)1.0f)) * 12.0f, curTile) || !this.isGroundPointPassable(this.unit.x + cos * 22.0f, this.unit.y + sin * 22.0f, curTile)) continue;
            float thr = threatMult > 0.0f ? this.sampleGroundThreatAt(this.unit.x + cos * 22.0f, this.unit.y + sin * 22.0f) * threatMult : 0.0f;
            float score = Math.abs(offset) * 0.08f + thr;
            if (!(score < bestScore)) continue;
            bestScore = score;
            bestAng = candAng;
            found = true;
        }
        if (!found) {
            int prefSign = this.ensureStrafeSign();
            for (float offset : GROUND_WIDE_FAN_ANGLES) {
                float sin;
                float candAng = baseAng + offset * (float)prefSign;
                float cos = Angles.trnsx((float)candAng, (float)1.0f);
                if (!this.isGroundPointPassable(this.unit.x + cos * 12.0f, this.unit.y + (sin = Angles.trnsy((float)candAng, (float)1.0f)) * 12.0f, curTile)) continue;
                bestAng = candAng;
                found = true;
                break;
            }
        }
        if (!found) {
            return false;
        }
        this.unit.movePref(vec.trns(bestAng, this.unit.speed() * speedScale));
        return true;
    }

    protected boolean isGroundPointPassable(float wx, float wy, @Nullable Tile curTile) {
        if (this.unit.isFlying()) {
            return true;
        }
        int tx = Mathf.floor((float)(wx / 8.0f));
        int ty = Mathf.floor((float)(wy / 8.0f));
        if (tx < 1 || ty < 1 || tx >= Vars.world.width() - 1 || ty >= Vars.world.height() - 1) {
            return false;
        }
        Tile t = Vars.world.tile(tx, ty);
        if (t == null || !this.unit.canPass(tx, ty)) {
            return false;
        }
        return !t.dangerous() || curTile != null && curTile.dangerous();
    }

    protected boolean tryPathfind(int pathTarget) {
        PathfinderCustom.Flowfield field;
        Tile tile = this.unit.tileOn();
        if (tile == null) {
            return false;
        }
        int costType = this.unit.type.flowfieldPathType;
        Tile bestTile = null;
        boolean ferro = this.isFerroUnit();
        if (!ferro && RVars.pathfinderCustom != null && (field = RVars.pathfinderCustom.getField(this.unit.team, costType, pathTarget)) != null) {
            boolean avoid = NeoplasmSettings.globalDeathAvoidance && !NeoplasmColonyManager.isAdrenalActive(this.unit.team);
            bestTile = this.selectThreatAwareStep(tile, field, avoid);
        }
        if ((bestTile == null || bestTile == tile) && Vars.pathfinder != null) {
            Pathfinder.Flowfield lf;
            Pathfinder.Flowfield vf = Vars.pathfinder.getField(this.unit.team, costType, 0);
            if (vf != null) {
                bestTile = Vars.pathfinder.getTargetTile(tile, vf);
            }
            if ((bestTile == null || bestTile == tile) && costType != 1 && (lf = Vars.pathfinder.getField(this.unit.team, 1, 0)) != null) {
                bestTile = Vars.pathfinder.getTargetTile(tile, lf);
            }
            if (ferro && bestTile != null && bestTile != tile && NeoplasmSettings.globalDeathAvoidance) {
                bestTile = this.selectFerroTacticalStep(tile, bestTile);
            }
        }
        if (bestTile != null && bestTile != tile && (costType != 2 || bestTile.floor().isLiquid)) {
            this.unit.movePref(vec.trns(this.unit.angleTo(bestTile.worldx(), bestTile.worldy()), this.unit.speed()));
            return true;
        }
        return false;
    }

    @Nullable
    protected Tile selectFerroTacticalStep(Tile tile, Tile direct) {
        int role = this.getUnitRole();
        if (role == 1) {
            return direct;
        }
        float directRisk = FerroTacticalGrid.getGroundRisk(this.unit.team, direct);
        if (directRisk < 1.0f) {
            return direct;
        }
        float dirAngle = Angles.angle((float)tile.x, (float)tile.y, (float)direct.x, (float)direct.y);
        float roleMult = role == 4 ? 6.5f : 3.2f;
        Tile best = direct;
        float bestScore = directRisk * roleMult;
        for (Point2 p : Geometry.d8) {
            float risk;
            float score;
            float candAng;
            float angDiff;
            Tile other = Vars.world.tile(tile.x + p.x, tile.y + p.y);
            if (other == null || other == direct || !this.unit.canPass((int)other.x, (int)other.y) || other.dangerous() && !tile.dangerous() || p.x != 0 && p.y != 0 && (!this.unit.canPass(tile.x + p.x, (int)tile.y) || !this.unit.canPass((int)tile.x, tile.y + p.y)) || (angDiff = Angles.angleDist((float)dirAngle, (float)(candAng = Angles.angle((float)tile.x, (float)tile.y, (float)other.x, (float)other.y)))) > 95.0f || !((score = (risk = FerroTacticalGrid.getGroundRisk(this.unit.team, other)) * roleMult + angDiff / 45.0f * 1.15f) < bestScore)) continue;
            bestScore = score;
            best = other;
        }
        return best;
    }

    public void pathfind(int pathTarget) {
        this.tryPathfind(pathTarget);
    }

    @Nullable
    protected Tile selectThreatAwareStep(Tile tile, PathfinderCustom.Flowfield field, boolean avoidThreat) {
        Tile direct = RVars.pathfinderCustom.getTargetTile(tile, field, true);
        if (!avoidThreat || direct == null || direct == tile) {
            return direct;
        }
        int role = this.getUnitRole();
        if (role == 1) {
            return direct;
        }
        float directThreat = NeoplasmColonyManager.getGroundThreat(this.unit.team, direct);
        if (directThreat < 1.0f) {
            return direct;
        }
        int selfWeight = field.weightAt(tile);
        if (selfWeight < 0) {
            return direct;
        }
        float roleMult = role == 4 ? 9.0f : 3.5f;
        Tile best = direct;
        float bestScore = Float.MAX_VALUE;
        for (Point2 p : Geometry.d8) {
            float t;
            float score;
            int w;
            Tile other = Vars.world.tile(tile.x + p.x, tile.y + p.y);
            if (other == null || !this.unit.canPass((int)other.x, (int)other.y) || other.dangerous() && !tile.dangerous() || p.x != 0 && p.y != 0 && (!this.unit.canPass(tile.x + p.x, (int)tile.y) || !this.unit.canPass((int)tile.x, tile.y + p.y)) || (w = field.weightAt(other)) < 0 || w > selfWeight || !((score = (float)w + (t = NeoplasmColonyManager.getGroundThreat(this.unit.team, other)) * roleMult) < bestScore)) continue;
            bestScore = score;
            best = other;
        }
        return best;
    }

    protected void tickGroundStuckRecovery() {
        if (this.unit.isFlying() || this.unit.isShooting()) {
            this.stuckSec = 0.0f;
            this.unstickTimer = 0.0f;
            this.stuckCheckX = this.unit.x;
            this.stuckCheckY = this.unit.y;
            return;
        }
        float dtSec = Time.delta / 60.0f;
        if (this.unstickTimer > 0.0f) {
            this.unstickTimer -= dtSec;
            float baseAng = this.target != null ? this.unit.angleTo((Position)this.target) : this.unit.rotation;
            float jukeAng = baseAng + (float)this.ensureStrafeSign() * 72.0f;
            this.unit.movePref(vec.trns(jukeAng, this.unit.speed()));
            return;
        }
        if (this.stuckCheckX < 0.0f) {
            this.stuckCheckX = this.unit.x;
            this.stuckCheckY = this.unit.y;
            return;
        }
        this.stuckSec += dtSec;
        if (this.stuckSec >= 1.4f) {
            if (this.unit.within(this.stuckCheckX, this.stuckCheckY, 8.0f)) {
                this.strafeSign = -this.ensureStrafeSign();
                this.unstickTimer = 0.6f;
            }
            this.stuckCheckX = this.unit.x;
            this.stuckCheckY = this.unit.y;
            this.stuckSec = 0.0f;
        }
    }
}

