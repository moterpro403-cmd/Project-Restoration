package classicMod;

import arc.Events;
import arc.struct.EnumSet;
import classicMod.content.*;
import classicMod.library.ai.NeoplasmHugAI;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmOverlay;
import mindustry.content.UnitTypes;
import mindustry.game.EventType;
import mindustry.mod.Mod;
import mindustry.type.UnitType;
import mindustry.world.Block;
import mindustry.world.meta.BlockFlag;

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

        // Equip vanilla Neoplasm crawlers (Renale / Latum) with threat-aware Neoplasm AI when AI-controlled,
        // and register Ferro-Swarm HQ/factory/drill BlockFlags with properly typed Java EnumSets.
        Events.on(EventType.ContentInitEvent.class, event -> {
            for (UnitType type : new UnitType[]{UnitTypes.renale, UnitTypes.latum}) {
                if (type == null || type.controller == null) continue;
                var original = type.controller;
                type.controller = unit -> RUnitTypes.useColonyAI(unit) ? new NeoplasmHugAI() : original.get(unit);
            }
            Block fNexus = content.block("restored-mind-ferro-nexus");
            if (fNexus != null) fNexus.flags = EnumSet.of(BlockFlag.core);
            for (String facName : new String[]{
                    "restored-mind-ferro-printer",
                    "restored-mind-ferro-foundry",
                    "restored-mind-ferro-assembler-drone-bay",
                    "restored-mind-ferro-singularity-bay",
                    "restored-mind-ferro-smelter",
                    "restored-mind-ferro-processor",
                    "restored-mind-ferro-air-hangar",
                    "restored-mind-ferro-siege-works",
                    "restored-mind-ferro-orbital-uplink",
                    "restored-mind-ferro-phase-breacher"
            }) {
                Block fb = content.block(facName);
                if (fb != null) fb.flags = EnumSet.of(BlockFlag.factory);
            }
            Block fOver = content.block("restored-mind-ferro-overclock-core");
            if (fOver != null) fOver.flags = EnumSet.of(BlockFlag.reactor);
            Block fVault = content.block("restored-mind-ferro-matter-vault");
            if (fVault != null) fVault.flags = EnumSet.of(BlockFlag.storage);
            Block fExt = content.block("restored-mind-ferro-extractor");
            if (fExt != null) fExt.flags = EnumSet.of(BlockFlag.drill);
        });
    }
}
