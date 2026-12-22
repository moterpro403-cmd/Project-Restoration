package classicMod;

import arc.Events;
import arc.struct.EnumSet;
import classicMod.content.*;
import classicMod.library.ai.FerroTacticalGrid;
import classicMod.library.ai.NeoplasmFlyingAI;
import classicMod.library.ai.NeoplasmHugAI;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmOverlay;
import mindustry.ai.Pathfinder;
import mindustry.ai.types.CommandAI;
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
        FerroTacticalGrid.init();
        NeoplasmOverlay.init();

        RUnitTypes.load();
        new RBlocks().load();

        PathfinderExtended.preloadAddons();
        PathfinderExtended.addonFieldTypes();

        // Equip vanilla Neoplasm crawlers (Renale / Latum) & all 10 Ferro-Swarm units with native Java combat AI,
        // and register Ferro-Swarm HQ/factory/drill BlockFlags with properly typed Java EnumSets.
        Events.on(EventType.ContentInitEvent.class, event -> {
            for (UnitType type : new UnitType[]{UnitTypes.renale, UnitTypes.latum}) {
                if (type == null || type.controller == null) continue;
                var original = type.controller;
                type.controller = unit -> RUnitTypes.useColonyAI(unit) ? new NeoplasmHugAI() : original.get(unit);
            }
            for (String flyName : new String[]{
                    "restored-mind-ferro-mite",
                    "restored-mind-ferro-nanobot",
                    "restored-mind-ferro-drone",
                    "restored-mind-ferro-constructor",
                    "restored-mind-ferro-harvester",
                    "restored-mind-ferro-hacker",
                    "restored-mind-ferro-disassembler",
                    "restored-mind-ferro-prism",
                    "restored-mind-ferro-aegis",
                    "restored-mind-ferro-overseer",
                    "restored-mind-ferro-archon"
            }) {
                UnitType ut = content.unit(flyName);
                if (ut == null) continue;
                ut.aiController = NeoplasmFlyingAI::new;
                ut.controller = unit -> RUnitTypes.useFerroAI(unit) ? new NeoplasmFlyingAI() : new CommandAI();
            }
            for (String legName : new String[]{
                    "restored-mind-ferro-volt",
                    "restored-mind-ferro-strider",
                    "restored-mind-ferro-wraith",
                    "restored-mind-ferro-reaper",
                    "restored-mind-ferro-tachyon",
                    "restored-mind-ferro-colossus"
            }) {
                UnitType ut = content.unit(legName);
                if (ut == null) continue;
                ut.flowfieldPathType = Pathfinder.costLegs;
                ut.allowLegStep = true;
                ut.aiController = NeoplasmHugAI::new;
                ut.controller = unit -> RUnitTypes.useFerroAI(unit) ? new NeoplasmHugAI() : new CommandAI();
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
                    "restored-mind-ferro-matter-forge",
                    "restored-mind-ferro-blueprint-lab",
                    "restored-mind-ferro-nano-hive",
                    "restored-mind-ferro-chronos-pylon",
                    "restored-mind-ferro-air-hangar",
                    "restored-mind-ferro-siege-works",
                    "restored-mind-ferro-orbital-uplink",
                    "restored-mind-ferro-phase-breacher",
                    "restored-mind-ferro-lidar-spire"
            }) {
                Block fb = content.block(facName);
                if (fb != null) fb.flags = EnumSet.of(BlockFlag.factory);
            }
            Block fJammer = content.block("restored-mind-ferro-jammer");
            if (fJammer != null) fJammer.flags = EnumSet.of(BlockFlag.turret);
            Block fFaraday = content.block("restored-mind-emp-faraday-tower");
            if (fFaraday != null) fFaraday.flags = EnumSet.of(BlockFlag.turret);
            Block fOver = content.block("restored-mind-ferro-overclock-core");
            if (fOver != null) fOver.flags = EnumSet.of(BlockFlag.reactor);
            Block fDyson = content.block("restored-mind-ferro-dyson-relay");
            if (fDyson != null) fDyson.flags = EnumSet.of(BlockFlag.reactor);
            Block fVault = content.block("restored-mind-ferro-matter-vault");
            if (fVault != null) fVault.flags = EnumSet.of(BlockFlag.storage);
            Block fExt = content.block("restored-mind-ferro-extractor");
            if (fExt != null) fExt.flags = EnumSet.of(BlockFlag.drill);
        });
    }
}
