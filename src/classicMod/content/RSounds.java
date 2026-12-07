package classicMod.content;

import arc.audio.Sound;
import mindustry.Vars;
import mindustry.gen.Sounds;

public class RSounds {
    public static Sound splat = load("splat", Sounds.none);
    public static Sound bioLoop = load("v146/bioLoop", Sounds.none);
    public static Sound largeExplosion = load("v146/largeExplosion", Sounds.explosion);
    public static Sound lasershoot = load("v146/lasershoot", Sounds.shootLaser);
    public static Sound missileTrail = load("v146/missileTrail", Sounds.loopMissileTrail);
    public static Sound pewc = load("v146/pew", Sounds.shoot);

    private static Sound load(String path, Sound fallback) {
        if (Vars.tree == null) return fallback;
        Sound loaded = Vars.tree.loadSound(path);
        return loaded != null ? loaded : fallback;
    }
}
