/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Core
 *  arc.Events
 *  arc.math.Mathf
 *  mindustry.Vars
 *  mindustry.game.EventType$ClientLoadEvent
 */
package classicMod.content;

import arc.Core;
import arc.Events;
import arc.math.Mathf;
import classicMod.content.RVars;
import classicMod.library.ai.PathfinderExtended;
import mindustry.Vars;
import mindustry.game.EventType;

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
    public static volatile boolean colonyAlerts = true;
    public static volatile boolean elementalCounterplay = true;
    public static volatile int strain = 0;
    public static volatile boolean intelHud = true;
    private static boolean initialized = false;

    public static void init() {
        if (initialized) {
            return;
        }
        initialized = true;
        NeoplasmSettings.refreshFromSettings();
        Events.on(EventType.ClientLoadEvent.class, e -> NeoplasmSettings.registerUI());
    }

    public static void refreshFromSettings() {
        if (Core.settings == null) {
            return;
        }
        infectionSpeed = Mathf.clamp((float)((float)Core.settings.getInt(KEY_SPEED, 100) / 100.0f), (float)0.5f, (float)2.0f);
        unitBudgetScale = Mathf.clamp((float)((float)Core.settings.getInt(KEY_BUDGET, 100) / 100.0f), (float)0.5f, (float)2.0f);
        globalDeathAvoidance = Core.settings.getBool(KEY_AVOIDANCE, true);
        coordinatedAssaults = Core.settings.getBool(KEY_ASSAULTS, true);
        mineSerpuloOres = Core.settings.getBool(KEY_SERPULO_ORES, true);
        difficulty = Mathf.clamp((int)Core.settings.getInt(KEY_DIFFICULTY, 0), (int)0, (int)2);
        tacticalOverlay = Core.settings.getBool(KEY_TACTICAL_OVERLAY, false);
        colonyAlerts = Core.settings.getBool(KEY_COLONY_ALERTS, true);
        elementalCounterplay = Core.settings.getBool(KEY_ELEMENTAL_COUNTERPLAY, true);
        strain = Mathf.clamp((int)Core.settings.getInt(KEY_STRAIN, 0), (int)0, (int)3);
        intelHud = Core.settings.getBool(KEY_INTEL_HUD, true);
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

    private static void registerUI() {
        if (Vars.headless || Vars.ui == null || Vars.ui.settings == null) {
            return;
        }
        Vars.ui.settings.addCategory(Core.bundle.get("setting.neoplasm.category", "Neoplasm: Living Infection"), "restored-mind-neoplasm-cardius", t -> {
            t.sliderPref(KEY_SPEED, 100, 50, 200, 10, i -> i + "%", val -> {
                infectionSpeed = Mathf.clamp((float)((float)val / 100.0f), (float)0.5f, (float)2.0f);
            });
            t.sliderPref(KEY_BUDGET, 100, 50, 200, 10, i -> i + "%", val -> {
                unitBudgetScale = Mathf.clamp((float)((float)val / 100.0f), (float)0.5f, (float)2.0f);
            });
            t.sliderPref(KEY_DIFFICULTY, 0, 0, 2, 1, i -> {
                if (i == 2) {
                    return Core.bundle.get("setting.neoplasm.diff.nightmare", "Nightmare");
                }
                if (i == 1) {
                    return Core.bundle.get("setting.neoplasm.diff.hard", "Hard");
                }
                return Core.bundle.get("setting.neoplasm.diff.normal", "Normal");
            }, val -> {
                difficulty = Mathf.clamp((int)val, (int)0, (int)2);
            });
            t.checkPref(KEY_AVOIDANCE, true, val -> {
                globalDeathAvoidance = val;
            });
            t.checkPref(KEY_ASSAULTS, true, val -> {
                coordinatedAssaults = val;
            });
            t.checkPref(KEY_ELEMENTAL_COUNTERPLAY, true, val -> {
                elementalCounterplay = val;
            });
            t.checkPref(KEY_SERPULO_ORES, true, val -> {
                mineSerpuloOres = val;
                RVars.loadOres();
                if (Vars.world != null && Vars.world.tiles != null) {
                    PathfinderExtended.refreshWorldTiles();
                }
            });
            t.checkPref(KEY_INTEL_HUD, true, val -> {
                intelHud = val;
            });
            t.checkPref(KEY_TACTICAL_OVERLAY, false, val -> {
                tacticalOverlay = val;
            });
            t.checkPref(KEY_COLONY_ALERTS, true, val -> {
                colonyAlerts = val;
            });
        });
    }
}

