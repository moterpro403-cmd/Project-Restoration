package classicMod;

import arc.Events;
import classicMod.content.*;
import classicMod.library.ai.NeoplasmHugAI;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmOverlay;
import mindustry.content.UnitTypes;
import mindustry.game.EventType;
import mindustry.mod.Mod;
import mindustry.type.UnitType;

import static mindustry.Vars.content;

/**
 * Standalone entry point for Neoplasm: Living Infection.
 */
public class ClassicMod extends Mod {
    public static final String internalMod = "restored-mind";

    public ClassicMod() {
        // Keep constructor empty: Mindustry instantiates Mod classes BEFORE Vars.content.createBaseContent()!
    }

    @Override
    public void loadContent() {
        NeoplasmSettings.init();
        RVars.loadOres();
        RVars.init_RVars();
        NeoplasmColonyManager.init();
        NeoplasmOverlay.init();

        RUnitTypes.load();
        new RBlocks().load();

        PathfinderExtended.preloadAddons();
        PathfinderExtended.addonFieldTypes();

        // Equip vanilla Neoplasm crawlers (Renale / Latum) with threat-aware Neoplasm AI when AI-controlled.
        Events.on(EventType.ContentInitEvent.class, event -> {
            for (UnitType type : new UnitType[]{UnitTypes.renale, UnitTypes.latum}) {
                if (type == null || type.controller == null) continue;
                var original = type.controller;
                type.controller = unit -> RUnitTypes.useColonyAI(unit) ? new NeoplasmHugAI() : original.get(unit);
            }
        });
    }
}
