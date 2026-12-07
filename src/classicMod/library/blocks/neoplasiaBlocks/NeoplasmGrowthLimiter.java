package classicMod.library.blocks.neoplasiaBlocks;

import arc.Events;
import arc.util.Time;
import mindustry.game.EventType;
import mindustry.game.Team;

/**
 * Team-wide expansion cooldown for non-cord Neoplasm structures.
 * Resets cleanly when loading a new world or resetting a match.
 */
public final class NeoplasmGrowthLimiter {
    private static final float expansionInterval = 45f;
    private static final float[] nextExpansion = new float[256];
    private static boolean initialized;

    static {
        java.util.Arrays.fill(nextExpansion, -1f);
    }

    private NeoplasmGrowthLimiter() {}

    public static void init() {
        if (initialized) return;
        initialized = true;
        Events.on(EventType.WorldLoadEvent.class, e -> clear());
        Events.on(EventType.ResetEvent.class, e -> clear());
    }

    public static void clear() {
        java.util.Arrays.fill(nextExpansion, -1f);
    }

    public static boolean allowExpansion(Team team) {
        if (team == null || team.id < 0 || team.id >= nextExpansion.length) return false;
        if (Time.time < nextExpansion[team.id]) return false;
        nextExpansion[team.id] = Time.time + expansionInterval;
        return true;
    }
}
