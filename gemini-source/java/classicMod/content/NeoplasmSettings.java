/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.math.Mathf
 */
package classicMod.content;

import arc.math.Mathf;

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
    public static volatile float infectionSpeed = 1.0f;
    public static volatile float unitBudgetScale = 1.0f;
    public static volatile boolean globalDeathAvoidance = true;
    public static volatile boolean coordinatedAssaults = true;
    public static volatile boolean mineSerpuloOres = true;
    public static volatile int difficulty = 0;
    public static volatile boolean tacticalOverlay = false;
    public static volatile boolean colonyAlerts = false;
    public static volatile boolean elementalCounterplay = true;
    public static volatile int strain = 0;
    public static volatile boolean intelHud = false;
    private static boolean initialized = false;

    public static void init() {
        if (initialized) {
            return;
        }
        initialized = true;
        NeoplasmSettings.refreshFromSettings();
    }

    public static void refreshFromSettings() {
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
        return difficulty == 2 ? 1.65f : (difficulty == 1 ? 1.3f : 1.0f);
    }

    public static float difficultyCorrosionMult() {
        return difficulty == 2 ? 1.6f : (difficulty == 1 ? 1.25f : 1.0f);
    }

    public static float difficultySpeedMult() {
        return difficulty == 2 ? 1.45f : (difficulty == 1 ? 1.2f : 1.0f);
    }

    public static float difficultyBudgetMult() {
        return difficulty == 2 ? 1.55f : (difficulty == 1 ? 1.25f : 1.0f);
    }

    public static float effectiveSpeed() {
        return Mathf.clamp((float)(infectionSpeed * NeoplasmSettings.difficultySpeedMult()), (float)0.4f, (float)2.8f);
    }
}

