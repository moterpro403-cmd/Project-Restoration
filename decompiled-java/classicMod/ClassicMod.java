/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Events
 *  arc.func.Func
 *  arc.struct.EnumSet
 *  mindustry.Vars
 *  mindustry.content.UnitTypes
 *  mindustry.entities.units.UnitController
 *  mindustry.game.EventType$ContentInitEvent
 *  mindustry.mod.Mod
 *  mindustry.type.UnitType
 *  mindustry.world.Block
 *  mindustry.world.meta.BlockFlag
 */
package classicMod;

import arc.Events;
import arc.func.Func;
import arc.struct.EnumSet;
import classicMod.content.NeoplasmSettings;
import classicMod.content.RBlocks;
import classicMod.content.RUnitTypes;
import classicMod.content.RVars;
import classicMod.library.ai.NeoplasmHugAI;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmOverlay;
import mindustry.Vars;
import mindustry.content.UnitTypes;
import mindustry.entities.units.UnitController;
import mindustry.game.EventType;
import mindustry.mod.Mod;
import mindustry.type.UnitType;
import mindustry.world.Block;
import mindustry.world.meta.BlockFlag;

public class ClassicMod
extends Mod {
    public static final String internalMod = "restored-mind";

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
        Events.on(EventType.ContentInitEvent.class, event -> {
            Block fExt;
            Block fVault;
            for (UnitType type : new UnitType[]{UnitTypes.renale, UnitTypes.latum}) {
                if (type == null || type.controller == null) continue;
                Func original = type.controller;
                type.controller = unit -> RUnitTypes.useColonyAI(unit) ? new NeoplasmHugAI() : (UnitController)original.get(unit);
            }
            Block fNexus = Vars.content.block("restored-mind-ferro-nexus");
            if (fNexus != null) {
                fNexus.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.core});
            }
            for (String facName : new String[]{"restored-mind-ferro-printer", "restored-mind-ferro-foundry", "restored-mind-ferro-assembler-drone-bay", "restored-mind-ferro-singularity-bay", "restored-mind-ferro-smelter", "restored-mind-ferro-processor", "restored-mind-ferro-air-hangar", "restored-mind-ferro-siege-works", "restored-mind-ferro-orbital-uplink", "restored-mind-ferro-phase-breacher"}) {
                Block fb = Vars.content.block(facName);
                if (fb == null) continue;
                fb.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.factory});
            }
            Block fOver = Vars.content.block("restored-mind-ferro-overclock-core");
            if (fOver != null) {
                fOver.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.reactor});
            }
            if ((fVault = Vars.content.block("restored-mind-ferro-matter-vault")) != null) {
                fVault.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.storage});
            }
            if ((fExt = Vars.content.block("restored-mind-ferro-extractor")) != null) {
                fExt.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.drill});
            }
        });
    }
}

