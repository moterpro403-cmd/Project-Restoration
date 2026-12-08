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
    /** Renders live ground/air threat heatmap & assault rally overlay on the map. */
    public static volatile boolean tacticalOverlay = false;
    /** Displays non-intrusive HUD toasts on evolution, surges, waves, and adaptations. */
    public static volatile boolean colonyAlerts = true;
    /** Enables water/cryofluid caustic reactions and fire/slag tile cauterization. */
    public static volatile boolean elementalCounterplay = true;
    /** 0 = Adaptive (dynamic), 1 = Mycelial Swarm, 2 = Armored Chitin, 3 = Spore Plague. */
    public static volatile int strain = 0;
    /** Shows compact collapsible live Colony Intel HUD panel when a Neoplasm colony is present. */
    public static volatile boolean intelHud = true;

    private static boolean initialized = false;

    public static void init() {
        if (initialized) return;
        initialized = true;
        refreshFromSettings();

        Events.on(EventType.ClientLoadEvent.class, e -> registerUI());
    }

    public static void refreshFromSettings() {
        if (Core.settings == null) return;
        infectionSpeed = Mathf.clamp(Core.settings.getInt(KEY_SPEED, 100) / 100f, 0.5f, 2.0f);
        unitBudgetScale = Mathf.clamp(Core.settings.getInt(KEY_BUDGET, 100) / 100f, 0.5f, 2.0f);
        globalDeathAvoidance = Core.settings.getBool(KEY_AVOIDANCE, true);
        coordinatedAssaults = Core.settings.getBool(KEY_ASSAULTS, true);
        mineSerpuloOres = Core.settings.getBool(KEY_SERPULO_ORES, true);
        difficulty = Mathf.clamp(Core.settings.getInt(KEY_DIFFICULTY, 0), 0, 2);
        tacticalOverlay = Core.settings.getBool(KEY_TACTICAL_OVERLAY, false);
        colonyAlerts = Core.settings.getBool(KEY_COLONY_ALERTS, true);
        elementalCounterplay = Core.settings.getBool(KEY_ELEMENTAL_COUNTERPLAY, true);
        strain = Mathf.clamp(Core.settings.getInt(KEY_STRAIN, 0), 0, 3);
        intelHud = Core.settings.getBool(KEY_INTEL_HUD, true);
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

    private static void registerUI() {
        if (Vars.headless || Vars.ui == null || Vars.ui.settings == null) return;

        Vars.ui.settings.addCategory(
                Core.bundle.get("setting.neoplasm.category", "Neoplasm: Living Infection"),
                "restored-mind-neoplasm-cardius",
                t -> {
                    t.sliderPref(KEY_SPEED, 100, 50, 200, 10, i -> i + "%", val -> {
                        infectionSpeed = Mathf.clamp(val / 100f, 0.5f, 2.0f);
                    });

                    t.sliderPref(KEY_BUDGET, 100, 50, 200, 10, i -> i + "%", val -> {
                        unitBudgetScale = Mathf.clamp(val / 100f, 0.5f, 2.0f);
                    });

                    t.sliderPref(KEY_DIFFICULTY, 0, 0, 2, 1, i -> {
                        if (i == 2) return Core.bundle.get("setting.neoplasm.diff.nightmare", "Nightmare");
                        if (i == 1) return Core.bundle.get("setting.neoplasm.diff.hard", "Hard");
                        return Core.bundle.get("setting.neoplasm.diff.normal", "Normal");
                    }, val -> {
                        difficulty = Mathf.clamp(val, 0, 2);
                    });

                    t.sliderPref(KEY_STRAIN, 0, 0, 3, 1, i -> {
                        if (i == 1) return Core.bundle.get("setting.neoplasm.strain.swarm", "Mycelial Swarm");
                        if (i == 2) return Core.bundle.get("setting.neoplasm.strain.chitin", "Armored Chitin");
                        if (i == 3) return Core.bundle.get("setting.neoplasm.strain.plague", "Spore Plague");
                        return Core.bundle.get("setting.neoplasm.strain.adaptive", "Adaptive");
                    }, val -> {
                        strain = Mathf.clamp(val, 0, 3);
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
                }
        );
    }
}
