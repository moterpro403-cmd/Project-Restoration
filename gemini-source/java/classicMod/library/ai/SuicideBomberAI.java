/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.geom.Position
 *  arc.struct.Seq
 *  mindustry.Vars
 *  mindustry.entities.Units
 *  mindustry.entities.units.WeaponMount
 *  mindustry.game.Team
 *  mindustry.gen.Building
 *  mindustry.gen.Teamc
 *  mindustry.world.blocks.distribution.Conveyor
 *  mindustry.world.blocks.liquid.Conduit
 *  mindustry.world.blocks.storage.CoreBlock$CoreBuild
 *  mindustry.world.meta.BlockFlag
 */
package classicMod.library.ai;

import arc.math.geom.Position;
import arc.struct.Seq;
import classicMod.content.NeoplasmSettings;
import classicMod.library.ai.NeoplasmAIController;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import mindustry.Vars;
import mindustry.entities.Units;
import mindustry.entities.units.WeaponMount;
import mindustry.game.Team;
import mindustry.gen.Building;
import mindustry.gen.Teamc;
import mindustry.world.blocks.distribution.Conveyor;
import mindustry.world.blocks.liquid.Conduit;
import mindustry.world.blocks.storage.CoreBlock;
import mindustry.world.meta.BlockFlag;

public class SuicideBomberAI
extends NeoplasmAIController {
    private static final BlockFlag[] BOMBER_FLAGS = new BlockFlag[]{BlockFlag.turret, BlockFlag.repair, BlockFlag.reactor, BlockFlag.generator, BlockFlag.core};

    private static float priorityBonus(BlockFlag flag) {
        if (flag == BlockFlag.turret) {
            return 110.0f;
        }
        if (flag == BlockFlag.repair) {
            return 90.0f;
        }
        if (flag == BlockFlag.reactor) {
            return 75.0f;
        }
        if (flag == BlockFlag.generator) {
            return 55.0f;
        }
        return 0.0f;
    }

    public Teamc findMainTarget(float x, float y, float range, boolean air, boolean ground) {
        boolean avoid = NeoplasmSettings.globalDeathAvoidance;
        CoreBlock.CoreBuild best = null;
        float bestScore = Float.MAX_VALUE;
        for (BlockFlag flag : BOMBER_FLAGS) {
            Seq list = Vars.indexer.getEnemy(this.unit.team(), flag);
            if (list == null || list.isEmpty()) continue;
            float bonus = SuicideBomberAI.priorityBonus(flag);
            for (int i = 0; i < list.size; ++i) {
                float thr;
                Building b = (Building)list.get(i);
                if (b == null || !b.isValid()) continue;
                float dst = this.unit.dst((Position)b);
                float score = dst + (thr = avoid ? NeoplasmColonyManager.sampleAirThreatSmooth(this.unit.team(), b.x, b.y) : 0.0f) * 34.0f - bonus;
                if (!(score < bestScore)) continue;
                bestScore = score;
                best = b;
            }
            if (best == null || flag == BlockFlag.repair) continue;
            return best;
        }
        return best != null ? best : this.unit.closestEnemyCore();
    }

    public void updateMovement() {
        if (this.invalid(this.target)) {
            this.target = this.findMainTarget(this.unit.x, this.unit.y, 9999.0f, this.unit.type.targetAir, this.unit.type.targetGround);
            if (this.target == null) {
                this.target = this.unit.closestEnemyCore();
            }
        }
        if (this.target != null) {
            this.ignore = this.unit.within((Position)this.target, 108.0f);
            this.routeAir();
        } else {
            this.ignore = false;
        }
        this.faceMovement();
    }

    public void updateWeapons() {
        boolean rotate;
        if (this.retarget() || this.invalid(this.target)) {
            this.target = this.findMainTarget(this.unit.x, this.unit.y, 9999.0f, this.unit.type.targetAir, this.unit.type.targetGround);
        }
        if (this.target == null) {
            this.target = this.unit.closestEnemyCore();
        }
        boolean overEnemy = this.unit.tileOn() != null && this.unit.tileOn().build != null && this.unit.tileOn().build.team != this.unit.team && !(this.unit.tileOn().block() instanceof Conveyor) && !(this.unit.tileOn().block() instanceof Conduit);
        boolean nearTarget = this.target != null && this.unit.within((Position)this.target, 24.0f);
        boolean dyingTrigger = false;
        if (this.unit.maxHealth > 0.0f && this.unit.health < this.unit.maxHealth * 0.24f) {
            dyingTrigger = Units.closestTarget((Team)this.unit.team, (float)this.unit.x, (float)this.unit.y, (float)44.0f, u -> u.isValid() && u.checkTarget(false, true), t -> t != null && t.isValid() && !(t.block instanceof Conveyor) && !(t.block instanceof Conduit)) != null;
        }
        boolean shoot = !this.unit.dead && (overEnemy || nearTarget || dyingTrigger);
        boolean bl = rotate = this.target != null || shoot;
        if (shoot) {
            for (WeaponMount mount : this.unit.mounts) {
                if (this.target == null) continue;
                mount.target = this.target;
            }
        }
        this.unit.controlWeapons(rotate, shoot);
    }

    public Teamc target(float x, float y, float range, boolean air, boolean ground) {
        return Units.closestTarget((Team)this.unit.team, (float)x, (float)y, (float)range, u -> u.checkTarget(air, ground), t -> ground && !(t.block instanceof Conveyor) && !(t.block instanceof Conduit));
    }
}

