package classicMod.content;

import arc.Core;
import arc.Events;
import arc.math.Mathf;
import classicMod.library.ai.PathfinderExtended;
import mindustry.Vars;
import mindustry.game.EventType;

/**
 * Live-configurable settings for Neoplasm: Living Infection.
 * Values are cached in static fields so gameplay/AI loops incur zero Core.settings map lookups.
 */
public class NeoplasmSettings {
    public static final String KEY_SPEED = "neoplasm-infection-speed";
    public static final String KEY_BUDGET = "neoplasm-brood-cap";
    public static final String KEY_AVOIDANCE = "neoplasm-global-death-avoidance";
    public static final String KEY_ASSAULTS = "neoplasm-coordinated-assaults";
    public static final String KEY_SERPULO_ORES = "neoplasm-mine-serpulo-ores";
    public static final String KEY_DIFFICULTY = "neoplasm-difficulty";
    public static final String KEY_TACTICAL_OVERLAY = "neoplasm-tactical-overlay";
    public static final String KEY_COLONY_ALERTS = "neoplasm-colony-alerts";
    public static final String KEY_ELEMENTAL_COUNTERPLAY = "neoplasm-elemental-counterplay";
    public static final String KEY_STRAIN = "neoplasm-strain";
    public static final String KEY_INTEL_HUD = "neoplasm-intel-hud";

    /** Heartbeat & spread speed multiplier (0.5x .. 2.0x). */
    public static volatile float infectionSpeed = 1.0f;
    /** Dynamic brood population cap multiplier (0.5x .. 2.0x). */
    public static volatile float unitBudgetScale = 1.0f;
    /** Enables global flowfield + multi-probe air death avoidance. */
    public static volatile boolean globalDeathAvoidance = true;
    /** Enables frontier rallying and coordinated assault wave pushes. */
    public static volatile boolean coordinatedAssaults = true;
    /** Allows Caustic Extractors to mine Serpulo raw ores in addition to Erekir ores. */
    public static volatile boolean mineSerpuloOres = true;
    /** 0 = Normal, 1 = Hard, 2 = Nightmare. */
    public static volatile int difficulty = 0;
    /** Renders live ground/air threat heatmap & assault rally overlay on the map (off for clean screen). */
    public static volatile boolean tacticalOverlay = false;
    /** On-screen HUD alert toasts disabled for clean, text-free gameplay. */
    public static volatile boolean colonyAlerts = false;
    /** Enables water/cryofluid caustic reactions and fire/slag tile cauterization (built-in). */
    public static volatile boolean elementalCounterplay = true;
    /** 0 = Adaptive (dynamic built-in). */
    public static volatile int strain = 0;
    /** On-screen Colony Intel HUD text panel disabled for clean gameplay. */
    public static volatile boolean intelHud = false;

    private static boolean initialized = false;

    public static void init() {
        if (initialized) return;
        initialized = true;
        refreshFromSettings();
    }

    public static void refreshFromSettings() {
        // All gameplay systems are built-in by default without requiring a Settings menu.
        infectionSpeed = 1.0f;
        unitBudgetScale = 1.0f;
        globalDeathAvoidance = true;
        coordinatedAssaults = true;
        mineSerpuloOres = true;
        difficulty = 0;
        tacticalOverlay = false;
        colonyAlerts = false;
        elementalCounterplay = true;
        strain = 0;
        intelHud = false;
    }

    public static float difficultyAdrenalMult() {
        return difficulty == 2 ? 1.65f : (difficulty == 1 ? 1.3f : 1f);
    }

    public static float difficultyCorrosionMult() {
        return difficulty == 2 ? 1.6f : (difficulty == 1 ? 1.25f : 1f);
    }

    public static float difficultySpeedMult() {
        return difficulty == 2 ? 1.45f : (difficulty == 1 ? 1.2f : 1f);
    }

    public static float difficultyBudgetMult() {
        return difficulty == 2 ? 1.55f : (difficulty == 1 ? 1.25f : 1f);
    }

    public static float effectiveSpeed() {
        return Mathf.clamp(infectionSpeed * difficultySpeedMult(), 0.4f, 2.8f);
    }
}
