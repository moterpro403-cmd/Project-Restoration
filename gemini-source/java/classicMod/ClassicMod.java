/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.Events
 *  arc.func.Func
 *  arc.struct.EnumSet
 *  mindustry.Vars
 *  mindustry.ai.types.CommandAI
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
import classicMod.library.ai.FerroTacticalGrid;
import classicMod.library.ai.NeoplasmFlyingAI;
import classicMod.library.ai.NeoplasmHugAI;
import classicMod.library.ai.PathfinderExtended;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
import classicMod.library.blocks.neoplasiaBlocks.NeoplasmOverlay;
import mindustry.Vars;
import mindustry.ai.types.CommandAI;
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
        FerroTacticalGrid.init();
        NeoplasmOverlay.init();
        RUnitTypes.load();
        new RBlocks().load();
        PathfinderExtended.preloadAddons();
        PathfinderExtended.addonFieldTypes();
        Events.on(EventType.ContentInitEvent.class, event -> {
            Block fExt;
            Block fVault;
            Block fDyson;
            Block block;
            Block fFaraday;
            void var4_15;
            UnitType ut;
            for (UnitType unitType : new UnitType[]{UnitTypes.renale, UnitTypes.latum}) {
                if (unitType == null || unitType.controller == null) continue;
                Func original = unitType.controller;
                unitType.controller = unit -> RUnitTypes.useColonyAI(unit) ? new NeoplasmHugAI() : (UnitController)original.get(unit);
            }
            for (String string : new String[]{"restored-mind-ferro-mite", "restored-mind-ferro-nanobot", "restored-mind-ferro-drone", "restored-mind-ferro-constructor", "restored-mind-ferro-harvester", "restored-mind-ferro-hacker", "restored-mind-ferro-disassembler", "restored-mind-ferro-prism", "restored-mind-ferro-aegis", "restored-mind-ferro-overseer", "restored-mind-ferro-archon"}) {
                ut = Vars.content.unit(string);
                if (ut == null) continue;
                ut.aiController = NeoplasmFlyingAI::new;
                ut.controller = unit -> RUnitTypes.useFerroAI(unit) ? new NeoplasmFlyingAI() : new CommandAI();
            }
            for (String string : new String[]{"restored-mind-ferro-volt", "restored-mind-ferro-strider", "restored-mind-ferro-wraith", "restored-mind-ferro-reaper", "restored-mind-ferro-tachyon", "restored-mind-ferro-colossus"}) {
                ut = Vars.content.unit(string);
                if (ut == null) continue;
                ut.flowfieldPathType = 1;
                ut.allowLegStep = true;
                ut.aiController = NeoplasmHugAI::new;
                ut.controller = unit -> RUnitTypes.useFerroAI(unit) ? new NeoplasmHugAI() : new CommandAI();
            }
            Block block2 = Vars.content.block("restored-mind-ferro-nexus");
            if (block2 != null) {
                block2.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.core});
            }
            String[] stringArray = new String[]{"restored-mind-ferro-printer", "restored-mind-ferro-foundry", "restored-mind-ferro-assembler-drone-bay", "restored-mind-ferro-singularity-bay", "restored-mind-ferro-smelter", "restored-mind-ferro-processor", "restored-mind-ferro-matter-forge", "restored-mind-ferro-blueprint-lab", "restored-mind-ferro-nano-hive", "restored-mind-ferro-chronos-pylon", "restored-mind-ferro-air-hangar", "restored-mind-ferro-siege-works", "restored-mind-ferro-orbital-uplink", "restored-mind-ferro-phase-breacher", "restored-mind-ferro-lidar-spire"};
            int n = stringArray.length;
            boolean bl = false;
            while (var4_15 < n) {
                String facName = stringArray[var4_15];
                Block fb = Vars.content.block(facName);
                if (fb != null) {
                    fb.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.factory});
                }
                ++var4_15;
            }
            Block fJammer = Vars.content.block("restored-mind-ferro-jammer");
            if (fJammer != null) {
                fJammer.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.turret});
            }
            if ((fFaraday = Vars.content.block("restored-mind-emp-faraday-tower")) != null) {
                fFaraday.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.turret});
            }
            if ((block = Vars.content.block("restored-mind-ferro-overclock-core")) != null) {
                block.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.reactor});
            }
            if ((fDyson = Vars.content.block("restored-mind-ferro-dyson-relay")) != null) {
                fDyson.flags = EnumSet.of((Enum[])new BlockFlag[]{BlockFlag.reactor});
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

