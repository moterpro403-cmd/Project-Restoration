/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.audio.Sound
 *  mindustry.Vars
 *  mindustry.gen.Sounds
 */
package classicMod.content;

import arc.audio.Sound;
import mindustry.Vars;
import mindustry.gen.Sounds;

public class RSounds {
    public static Sound splat = RSounds.load("splat", Sounds.none);
    public static Sound bioLoop = RSounds.load("v146/bioLoop", Sounds.none);
    public static Sound largeExplosion = RSounds.load("v146/largeExplosion", Sounds.explosion);
    public static Sound lasershoot = RSounds.load("v146/lasershoot", Sounds.shootLaser);
    public static Sound missileTrail = RSounds.load("v146/missileTrail", Sounds.loopMissileTrail);
    public static Sound pewc = RSounds.load("v146/pew", Sounds.shoot);

    private static Sound load(String path, Sound fallback) {
        if (Vars.tree == null) {
            return fallback;
        }
        Sound loaded = Vars.tree.loadSound(path);
        return loaded != null ? loaded : fallback;
    }
}

