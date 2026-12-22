/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.Angles
 *  arc.math.Mathf
 *  arc.math.geom.Geometry
 *  arc.math.geom.Point2
 *  arc.math.geom.Position
 *  arc.util.Time
 *  mindustry.Vars
 *  mindustry.core.World
 *  mindustry.entities.Sized
 *  mindustry.entities.Units
 *  mindustry.entities.units.WeaponMount
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Groups
 *  mindustry.gen.Teamc
 *  mindustry.gen.Unit
 *  mindustry.world.Tile
 *  mindustry.world.blocks.defense.turrets.Turret$TurretBuild
 *  mindustry.world.blocks.storage.CoreBlock$CoreBuild
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.ai;

import arc.math.Angles;
import arc.math.Mathf;
import arc.math.geom.Geometry;
import arc.math.geom.Point2;
import arc.math.geom.Position;
import arc.util.Time;
import classicMod.content.NeoplasmSettings;
import classicMod.library.ai.NeoplasmAIController;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.core.World;
import mindustry.entities.Sized;
import mindustry.entities.Units;
import mindustry.entities.units.WeaponMount;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Groups;
import mindustry.gen.Teamc;
import mindustry.gen.Unit;
import mindustry.world.Tile;
import mindustry.world.blocks.defense.turrets.Turret;
import mindustry.world.blocks.storage.CoreBlock;
import mindustry.world.meta.BlockFlag;

public class NeoplasmHugAI
extends NeoplasmAIController {
    public Teamc findTarget(float x, float y, float range, boolean air, boolean ground) {
        Teamc near;
        float defenseR = Math.max(this.unit.type.range * 1.1f, 128.0f);
        Teamc closeThreat = Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)defenseR, u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid() && (t instanceof Turret.TurretBuild || t.within(x, y, Math.max(this.unit.hitSize * 2.5f, 48.0f))));
        if (closeThreat != null) {
            return closeThreat;
        }
        Teamc result = this.findMainTarget(x, y, range, air, ground);
        if (this.checkTarget(result, x, y, range) && (near = this.target(x, y, range, air, ground)) != null) {
            return near;
        }
        return result != null ? result : Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)this.fullMapRange(), u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid());
    }

    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        Teamc fallback;
        Teamc core = this.targetFlag(x, y, BlockFlag.core, true);
        if (core != null && Mathf.within((float)x, (float)y, (float)core.getX(), (float)core.getY(), (float)range)) {
            return core;
        }
        if (this.unit.type != null && this.unit.type.targetFlags != null) {
            for (BlockFlag flag : this.unit.type.targetFlags) {
                Teamc result;
                if (!(flag == null ? (result = this.target(x, y, range, air, ground)) != null : ground && (result = this.targetFlag(x, y, flag, true)) != null)) continue;
                return result;
            }
        }
        if ((fallback = this.target(x, y, Math.max(range * 1.6f, 360.0f), air, ground)) != null) {
            return fallback;
        }
        if (core != null) {
            return core;
        }
        if (ground) {
            for (BlockFlag f : new BlockFlag[]{BlockFlag.turret, BlockFlag.factory, BlockFlag.reactor, BlockFlag.generator}) {
                Teamc fb = this.targetFlag(x, y, f, true);
                if (fb == null) continue;
                return fb;
            }
        }
        return Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)this.fullMapRange(), u -> u.isValid() && u.checkTarget(air, ground), t -> ground && t.isValid());
    }

    public void updateMovement() {
        Building targetBuild;
        Tile spawner;
        if (this.tryRetreatToSanctuary()) {
            this.faceMovement();
            return;
        }
        if (this.getUnitRole() == 4 && this.unit.type != null && "restored-mind-brood-weaver".equals(this.unit.type.name) && this.updateGroundMedicEscort()) {
            return;
        }
        CoreBlock.CoreBuild core = this.unit.closestEnemyCore();
        if (core != null && this.unit.within((Position)core, this.unit.range() / 1.1f + (float)(core.block.size * 8) / 2.0f)) {
            this.target = core;
            for (WeaponMount mount : this.unit.mounts) {
                if (!mount.weapon.controllable || !mount.weapon.bullet.collidesGround) continue;
                mount.target = core;
            }
        }
        boolean move = true;
        if (this.target == null && Vars.state.rules.waves && this.unit.team == Vars.state.rules.defaultTeam && (spawner = this.getClosestSpawner()) != null && this.unit.within((Position)spawner, Vars.state.rules.dropZoneRadius + 120.0f)) {
            move = false;
        }
        float effRange = Math.max(this.unit.type.range, 64.0f);
        Building building = targetBuild = this.target instanceof Building ? (Building)this.target : null;
        if (this.target != null && this.unit.within((Position)this.target, effRange) && !World.raycast((int)this.unit.tileX(), (int)this.unit.tileY(), (int)this.target.tileX(), (int)this.target.tileY(), (x, y) -> {
            for (Point2 p : Geometry.d4c) {
                int nx = x + p.x;
                int ny = y + p.y;
                Tile nt = Vars.world.tile(nx, ny);
                if (targetBuild != null && nt != null && nt.build == targetBuild || this.unit.canPass(nx, ny)) continue;
                return true;
            }
            return false;
        })) {
            boolean isTank;
            this.stuckSec = 0.0f;
            this.unstickTimer = 0.0f;
            this.stuckCheckX = this.unit.x;
            this.stuckCheckY = this.unit.y;
            int role = this.getUnitRole();
            boolean isVoltRunner = this.unit.type != null && "restored-mind-ferro-volt".equals(this.unit.type.name);
            boolean isCrawler = !this.unit.type.omniMovement && this.unit.type.crushDamage > 0.0f || isVoltRunner;
            boolean bl = isTank = !this.unit.type.omniMovement && !this.unit.type.faceTarget;
            if (isCrawler) {
                float contactDist;
                float f;
                Teamc teamc = this.target;
                if (teamc instanceof Sized) {
                    Sized s = (Sized)teamc;
                    f = s.hitSize();
                } else {
                    f = 1.0f;
                }
                float tgtHit = f;
                float f2 = contactDist = isVoltRunner ? Math.max(18.0f, (this.unit.hitSize + tgtHit) * 0.65f) : (this.unit.hitSize + tgtHit) * 0.45f;
                if (!this.unit.within((Position)this.target, contactDist)) {
                    this.unit.movePref(vec.set((Position)this.target).sub((Position)this.unit).limit(this.unit.speed()));
                }
            } else if (isTank) {
                if (this.unit.within((Position)this.target, effRange * 0.4f)) {
                    float backX = this.unit.x + (this.unit.x - this.target.getX());
                    float backY = this.unit.y + (this.unit.y - this.target.getY());
                    this.moveTowardGroundSafe(backX, backY, 0.85f, true);
                } else if (!this.unit.within((Position)this.target, effRange * 0.76f)) {
                    this.moveTowardGroundSafe(this.target.getX(), this.target.getY(), 1.0f, true);
                }
            } else if (role == 2) {
                if (this.unit.within((Position)this.target, effRange * 0.54f)) {
                    float kiteX = this.unit.x + (this.unit.x - this.target.getX());
                    float kiteY = this.unit.y + (this.unit.y - this.target.getY());
                    this.moveTowardGroundSafe(kiteX, kiteY, 0.92f, true);
                } else if (!this.unit.within((Position)this.target, effRange * 0.84f)) {
                    this.moveTowardGroundSafe(this.target.getX(), this.target.getY(), 1.0f, true);
                } else {
                    this.performSafeGroundStrafe(true);
                }
            } else {
                float holdMult;
                float f = holdMult = role == 1 ? 0.7f : 0.58f;
                if (this.unit.within((Position)this.target, effRange * holdMult)) {
                    this.performSafeGroundStrafe(role != 1);
                } else {
                    this.moveTowardGroundSafe(this.target.getX(), this.target.getY(), 1.0f, role != 1);
                }
            }
        } else if (move && !this.tryPushBreach()) {
            if (this.shouldRallyAtFront()) {
                if (!this.unit.within(NeoplasmHugAI.rallyTmp.x, NeoplasmHugAI.rallyTmp.y, 44.0f)) {
                    if (!this.moveTowardGroundSafe(NeoplasmHugAI.rallyTmp.x, NeoplasmHugAI.rallyTmp.y, 1.0f, true)) {
                        this.tryPathfind(0);
                    }
                } else {
                    float sy;
                    Tile cur = this.unit.tileOn();
                    float ang = this.unit.angleTo(NeoplasmHugAI.rallyTmp.x, NeoplasmHugAI.rallyTmp.y) + 90.0f * (float)this.ensureStrafeSign();
                    float sx = this.unit.x + Angles.trnsx((float)ang, (float)16.0f);
                    if (this.isGroundPointPassable(sx, sy = this.unit.y + Angles.trnsy((float)ang, (float)16.0f), cur)) {
                        this.unit.movePref(vec.trns(ang, this.unit.speed() * 0.35f));
                    }
                }
            } else {
                boolean directChase;
                int role = this.getUnitRole();
                boolean avoidThreat = role != 1;
                boolean bl = directChase = this.target != null && (core == null || this.target != core && (this.unit.within((Position)this.target, 520.0f) || this.unit.dst((Position)this.target) < this.unit.dst((Position)core) * 0.78f));
                if (directChase) {
                    if (!this.moveTowardGroundSafe(this.target.getX(), this.target.getY(), 1.0f, avoidThreat) && core != null) {
                        this.tryPathfind(0);
                    }
                } else if (!this.tryPathfind(0) && this.target != null) {
                    this.moveTowardGroundSafe(this.target.getX(), this.target.getY(), 1.0f, avoidThreat);
                }
                this.tickGroundStuckRecovery();
            }
        }
        if (this.unit.type.canBoost && this.unit.elevation > 0.001f && !this.unit.onSolid()) {
            this.unit.elevation = Mathf.approachDelta((float)this.unit.elevation, (float)0.0f, (float)this.unit.type.riseSpeed);
        }
        if (this.unit.type.faceTarget) {
            this.faceTarget();
        } else {
            this.faceMovement();
        }
    }

    private void performSafeGroundStrafe(boolean avoidThreat) {
        float y2;
        int altSign;
        float a2;
        float x2;
        boolean safe1;
        if (this.target == null) {
            return;
        }
        Tile cur = this.unit.tileOn();
        int sign = this.ensureStrafeSign();
        if (this.strafeFlipCd > 0.0f) {
            this.strafeFlipCd = Math.max(0.0f, this.strafeFlipCd - Time.delta);
        }
        float toTgt = this.unit.angleTo((Position)this.target);
        float a1 = toTgt + 90.0f * (float)sign;
        float x1 = this.unit.x + Angles.trnsx((float)a1, (float)18.0f);
        float y1 = this.unit.y + Angles.trnsy((float)a1, (float)18.0f);
        boolean pass1 = this.isGroundPointPassable(x1, y1, cur);
        float curThr = avoidThreat && NeoplasmSettings.globalDeathAvoidance ? this.sampleGroundThreatAt(this.unit.x, this.unit.y) : 0.0f;
        boolean bl = safe1 = !avoidThreat || !NeoplasmSettings.globalDeathAvoidance || this.sampleGroundThreatAt(x1, y1) <= curThr + 0.65f;
        if (pass1 && (safe1 || this.strafeFlipCd > 0.0f)) {
            this.unit.movePref(vec.trns(a1, this.unit.speed() * 0.84f));
            return;
        }
        if ((!pass1 || this.strafeFlipCd <= 0.0f) && this.isGroundPointPassable(x2 = this.unit.x + Angles.trnsx((float)(a2 = toTgt + 90.0f * (float)(altSign = -sign)), (float)18.0f), y2 = this.unit.y + Angles.trnsy((float)a2, (float)18.0f), cur)) {
            this.strafeSign = altSign;
            this.strafeFlipCd = 105.0f;
            this.unit.movePref(vec.trns(a2, this.unit.speed() * 0.84f));
        }
    }

    private boolean updateGroundMedicEscort() {
        float destY;
        Unit anchor;
        Unit bestInjured = null;
        float bestInjScore = Float.MAX_VALUE;
        Unit bestFront = null;
        float bestFrontDist = Float.MAX_VALUE;
        for (Unit a : Groups.unit) {
            float sc;
            if (a == null || a == this.unit || !a.isValid() || a.team != this.unit.team || a.type == null || a.type.weapons.size == 0 || "restored-mind-brood-weaver".equals(a.type.name) || "restored-mind-neoplasm-larva".equals(a.type.name)) continue;
            float d = this.unit.dst((Position)a);
            if (d <= 340.0f && a.health < a.maxHealth * 0.92f && (sc = d - a.maxHealth * 0.03f) < bestInjScore) {
                bestInjScore = sc;
                bestInjured = a;
            }
            if (bestInjured != null || !(d <= 420.0f) || !(a.maxHealth >= 450.0f) || !(d < bestFrontDist)) continue;
            bestFrontDist = d;
            bestFront = a;
        }
        Unit unit = anchor = bestInjured != null ? bestInjured : bestFront;
        if (anchor == null) {
            return false;
        }
        NeoplasmColonyManager.ColonyState st = NeoplasmColonyManager.get(this.unit.team);
        float safeAng = st != null && st.sanctX >= 0.0f && !anchor.within(st.sanctX, st.sanctY, 24.0f) ? anchor.angleTo(st.sanctX, st.sanctY) : anchor.rotation + 180.0f;
        float destX = anchor.x + Angles.trnsx((float)safeAng, (float)52.0f);
        if (!this.unit.within(destX, destY = anchor.y + Angles.trnsy((float)safeAng, (float)52.0f), 28.0f)) {
            if (!this.moveTowardGroundSafe(destX, destY, 1.0f, true)) {
                this.pathfind(0);
            }
        } else if (this.target != null && this.unit.within((Position)this.target, 76.0f)) {
            float awayX = this.unit.x + (this.unit.x - this.target.getX());
            float awayY = this.unit.y + (this.unit.y - this.target.getY());
            this.moveTowardGroundSafe(awayX, awayY, 0.9f, true);
        }
        if (this.target != null && this.unit.within((Position)this.target, this.unit.type.range)) {
            this.faceTarget();
        } else {
            this.faceMovement();
        }
        return true;
    }
}

