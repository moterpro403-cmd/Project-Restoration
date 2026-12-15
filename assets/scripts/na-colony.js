// Neoplasm: Living Infection + Apex - Shared Mega-Colony Graph & Manager Sync (v1.5.9)
// Performs ONE unified Groups.build + Groups.unit scan per adaptive refresh window
// and shares connected components, supply inventories, and live colony telemetry,
// and containment registries across na-routing, na-planner, na-director, na-spawners, and na-containment.

var campaignMod = require("na-campaign");

var ASSIMILABLE_EREKIR_INDUSTRY = {
    "turbine-condenser": true,
    "chemical-combustion-chamber": true,
    "pyrolysis-generator": true,
    "flux-reactor": true,
    "neoplasia-reactor": true,
    "tank-fabricator": true,
    "tank-refabricator": true,
    "ship-fabricator": true,
    "ship-refabricator": true,
    "mech-fabricator": true,
    "mech-refabricator": true,
    "prime-refabricator": true,
    "tank-assembler": true,
    "ship-assembler": true,
    "mech-assembler": true,
    "silicon-arc-furnace": true,
    "electrolyzer": true,
    "oxidation-chamber": true
};

var PLAYER_CONTAINMENT_BLOCKS = {
    "restored-mind-bio-containment-wall": true,
    "restored-mind-cryo-washer": true,
    "restored-mind-pyro-cauterizer": true,
    "restored-mind-uv-disruptor": true,
    "restored-mind-quarantine-pylon": true,
    "restored-mind-quarantine-scanner": true,
    "restored-mind-thermal-lance": true,
    "restored-mind-cryo-mortar": true,
    "restored-mind-bio-containment-wall-large": true,
    "restored-mind-arc-sterilizer": true,
    "restored-mind-cryo-dome": true,
    "restored-mind-plasma-incinerator": true,
    "restored-mind-quarantine-fabricator": true,
    "restored-mind-quarantine-drydock": true,
    "restored-mind-orbital-sterilizer": true,
    "restored-mind-antigen-synthesizer": true,
    "restored-mind-skyguard-flak": true,
    "restored-mind-nanite-dispenser": true
};

var PLAYER_CONTAINMENT_UNITS = {
    "restored-mind-sterilizer-drone": true,
    "restored-mind-cleanser-tank": true,
    "restored-mind-ashgate-purifier": true,
    "restored-mind-aegis-sovereign": true,
    "restored-mind-bulwark-warden": true,
    "restored-mind-cordon-drone": true,
    "restored-mind-quarantine-nanite": true,
    "restored-mind-nanite-swarm": true
};

var refs = {
    ready: false,
    heartBlock: null,
    cordBlock: null,
    drillBlock: null,
    oxideBlock: null,
    carbonDigestorBlock: null,
    tungstenCalcifierBlock: null,
    hyperOxideBlock: null,
    adrenalFermenterBlock: null,
    synapseBlock: null,
    carapaceBlock: null,
    toleBlock: null,
    storageSacBlock: null,
    payloadDriverBlock: null,
    bioLoaderBlock: null,
    bioUnloaderBlock: null,
    bioConveyorBlock: null,
    bioRouterBlock: null,
    payloadLoaderBlock: null,
    payloadUnloaderBlock: null,
    payloadCatapultBlock: null,
    blightVentBlock: null,
    chitinBastionBlock: null,
    tendrilSnareBlock: null,
    spineLanceBlock: null,
    aegisGlandBlock: null,
    burrowMawBlock: null,
    siphonMawBlock: null,
    flakPolypBlock: null,
    sporeHowitzerBlock: null,
    acidSprayerBlock: null,
    carapaceGateBlock: null,
    sporeBeaconBlock: null,
    palliumPod: null,
    behemothPod: null,
    palliumUnit: null,
    behemothUnit: null,
    mineBlock: null,
    mortarBlock: null,
    bloomBlock: null,
    bioPumpBlock: null,
    arkyicDigestorBlock: null,
    magmaSpitterBlock: null,
    arkyciteLiquid: null,
    slagLiquid: null,
    waterLiquid: null,
    oilLiquid: null,
    mitePod: null,
    viperPod: null,
    matriarchPod: null,
    leviathanPod: null,
    riftPod: null,
    infectorPod: null,
    ramPod: null,
    waspPod: null,
    colossusPod: null,
    weaverPod: null,
    lurkerPod: null,
    dropLauncherBlock: null,
    dropHuskBlock: null,
    pylonBlock: null,
    wallBlock: null,
    wallLargeBlock: null,
    cryoDomeBlock: null,
    scannerBlock: null,
    orbitalBeaconBlock: null,
    antigenLabBlock: null,
    skyguardBlock: null,
    naniteDispenserBlock: null,
    miteUnit: null,
    viperUnit: null,
    matriarchUnit: null,
    leviathanUnit: null,
    riftSovereignUnit: null,
    infectorUnit: null,
    ramUnit: null,
    waspUnit: null,
    colossusUnit: null,
    weaverUnit: null,
    lurkerUnit: null,
    scavengerUnit: null,
    vesicleUnit: null,
    larvaUnit: null,
    sterilizerDroneUnit: null,
    cleanserTankUnit: null,
    ashgatePurifierUnit: null,
    aegisSovereignUnit: null,
    bulwarkWardenUnit: null,
    cordonDroneUnit: null,
    naniteUnit: null,
    naniteSwarmUnit: null,
    rotStatus: null,
    sterileStatus: null,
    frenzyStatus: null,
    shockedStatus: null,
    hematoDrainStatus: null,
    antigenPurgedStatus: null,
    naniteDissolutionStatus: null,
    dormantSporesStatus: null,
    creepSurgeStatus: null,
    creepMireStatus: null,
    tierItems: null,
    canonicalTierItems: null,
    berylliumItem: null,
    copperItem: null,
    leadItem: null,
    sandItem: null,
    scrapItem: null,
    metaglassItem: null,
    oxideItem: null,
    graphiteItem: null,
    tungstenItem: null,
    coalItem: null,
    titaniumItem: null,
    siliconItem: null,
    plastaniumItem: null,
    sporePodItem: null,
    pyratiteItem: null,
    blastItem: null,
    dormantCystItem: null,
    thoriumItem: null,
    carbideItem: null,
    surgeItem: null,
    phaseItem: null,
    fissileItem: null,
    neoplasmLiquid: null,
    itemTierMap: null,
    spawnerReqCache: {}
};

var snap = {
    version: 0,
    totalOrgans: 0,
    refreshAccum: 999,
    currentInterval: 0.85,
    teams: {},
    teamList: [],
    primaryColony: null,
    pylons: [],
    bulkheads: [],
    scanners: [],
    antigenLabs: [],
    skyguards: [],
    naniteDispensers: [],
    quarantineNanites: [],
    naniteSwarms: [],
    allNeoplasmBuilds: [],
    allLeviathanPods: [],
    allT5Pods: [],
    allDropLaunchers: [],
    allDropHusks: [],
    allPayloadDrivers: [],
    allPayloadCatapults: [],
    liveLeviathans: [],
    liveT5Bosses: [],
    enemyTurrets: [],
    enemyIndustry: [],
    infestedTurrets: [],
    infestedIndustry: [],
    bioUnits: []
};

function safeBlock(name) {
    try {
        return Vars.content.block(name);
    } catch (e) {
        return null;
    }
}

function safeUnit(name) {
    try {
        return Vars.content.unit(name);
    } catch (e) {
        return null;
    }
}

function safeItem(name) {
    try {
        return Vars.content.item(name);
    } catch (e) {
        return null;
    }
}

function safeStatus(name) {
    try {
        return Vars.content.statusEffect(name);
    } catch (e) {
        return null;
    }
}

function ensureRefs() {
    if (!refs.heartBlock) refs.heartBlock = safeBlock("restored-mind-neoplasm-cardius");
    if (!refs.cordBlock) refs.cordBlock = safeBlock("restored-mind-cord");
    if (!refs.drillBlock) refs.drillBlock = safeBlock("restored-mind-drill");
    if (!refs.oxideBlock) refs.oxideBlock = safeBlock("restored-mind-neoplasm-oxide");
    if (!refs.carbonDigestorBlock) refs.carbonDigestorBlock = safeBlock("restored-mind-neoplasm-carbon-digestor");
    if (!refs.tungstenCalcifierBlock) refs.tungstenCalcifierBlock = safeBlock("restored-mind-neoplasm-tungsten-calcifier");
    if (!refs.hyperOxideBlock) refs.hyperOxideBlock = safeBlock("restored-mind-neoplasm-hyper-oxide");
    if (!refs.adrenalFermenterBlock) refs.adrenalFermenterBlock = safeBlock("restored-mind-neoplasm-adrenal-fermenter");
    if (!refs.synapseBlock) refs.synapseBlock = safeBlock("restored-mind-neoplasm-synapse");
    if (!refs.carapaceBlock) refs.carapaceBlock = safeBlock("restored-mind-neoplasm-carapace");
    if (!refs.toleBlock) refs.toleBlock = safeBlock("restored-mind-neoplasm-tole");
    if (!refs.storageSacBlock) refs.storageSacBlock = safeBlock("restored-mind-neoplasm-storage-sac");
    if (!refs.payloadDriverBlock) refs.payloadDriverBlock = safeBlock("restored-mind-neoplasm-payload-driver");
    if (!refs.bioLoaderBlock) refs.bioLoaderBlock = safeBlock("restored-mind-neoplasm-bio-loader");
    if (!refs.bioUnloaderBlock) refs.bioUnloaderBlock = safeBlock("restored-mind-neoplasm-bio-unloader");
    if (!refs.bioConveyorBlock) refs.bioConveyorBlock = safeBlock("restored-mind-neoplasm-bio-conveyor");
    if (!refs.bioRouterBlock) refs.bioRouterBlock = safeBlock("restored-mind-neoplasm-bio-router");
    if (!refs.payloadLoaderBlock) refs.payloadLoaderBlock = safeBlock("restored-mind-neoplasm-payload-loader");
    if (!refs.payloadUnloaderBlock) refs.payloadUnloaderBlock = safeBlock("restored-mind-neoplasm-payload-unloader");
    if (!refs.payloadCatapultBlock) refs.payloadCatapultBlock = safeBlock("restored-mind-neoplasm-payload-catapult");
    if (!refs.blightVentBlock) refs.blightVentBlock = safeBlock("restored-mind-neoplasm-blight-vent");
    if (!refs.bioPumpBlock) refs.bioPumpBlock = safeBlock("restored-mind-neoplasm-bio-pump");
    if (!refs.arkyicDigestorBlock) refs.arkyicDigestorBlock = safeBlock("restored-mind-neoplasm-arkyic-digestor");
    if (!refs.magmaSpitterBlock) refs.magmaSpitterBlock = safeBlock("restored-mind-neoplasm-magma-spitter");
    if (!refs.chitinBastionBlock) refs.chitinBastionBlock = safeBlock("restored-mind-neoplasm-chitin-bastion");
    if (!refs.tendrilSnareBlock) refs.tendrilSnareBlock = safeBlock("restored-mind-neoplasm-tendril-snare");
    if (!refs.spineLanceBlock) refs.spineLanceBlock = safeBlock("restored-mind-neoplasm-spine-lance");
    if (!refs.aegisGlandBlock) refs.aegisGlandBlock = safeBlock("restored-mind-neoplasm-aegis-gland");
    if (!refs.burrowMawBlock) refs.burrowMawBlock = safeBlock("restored-mind-neoplasm-burrow-maw");
    if (!refs.siphonMawBlock) refs.siphonMawBlock = safeBlock("restored-mind-neoplasm-siphon-maw");
    if (!refs.flakPolypBlock) refs.flakPolypBlock = safeBlock("restored-mind-neoplasm-flak-polyp");
    if (!refs.sporeHowitzerBlock) refs.sporeHowitzerBlock = safeBlock("restored-mind-neoplasm-spore-howitzer");
    if (!refs.acidSprayerBlock) refs.acidSprayerBlock = safeBlock("restored-mind-neoplasm-acid-sprayer");
    if (!refs.carapaceGateBlock) refs.carapaceGateBlock = safeBlock("restored-mind-neoplasm-carapace-gate");
    if (!refs.sporeBeaconBlock) refs.sporeBeaconBlock = safeBlock("restored-mind-neoplasm-spore-beacon");
    if (!refs.palliumPod) refs.palliumPod = safeBlock("restored-mind-neoplasm-agrili-pod");
    if (!refs.behemothPod) refs.behemothPod = safeBlock("restored-mind-neoplasm-behemoth-pod");
    if (!refs.palliumUnit) refs.palliumUnit = safeUnit("restored-mind-pallium");
    if (!refs.behemothUnit) refs.behemothUnit = safeUnit("restored-mind-neoplasm-behemoth");
    if (!refs.mineBlock) refs.mineBlock = safeBlock("restored-mind-Neoplasia-Bomb");
    if (!refs.mortarBlock) refs.mortarBlock = safeBlock("restored-mind-neoplasm-mortar");
    if (!refs.bloomBlock) refs.bloomBlock = safeBlock("restored-mind-neoplasm-bloom");
    try {
        if (!refs.arkyciteLiquid) refs.arkyciteLiquid = Vars.content.liquid("arkycite");
        if (!refs.slagLiquid) refs.slagLiquid = Vars.content.liquid("slag");
        if (!refs.waterLiquid) refs.waterLiquid = Vars.content.liquid("water");
        if (!refs.oilLiquid) refs.oilLiquid = Vars.content.liquid("oil");
        if (!refs.neoplasmLiquid) refs.neoplasmLiquid = Vars.content.liquid("neoplasm");
    } catch (eLiq) {}

    if (!refs.mitePod) refs.mitePod = safeBlock("restored-mind-neoplasm-mite-pod");
    if (!refs.viperPod) refs.viperPod = safeBlock("restored-mind-neoplasm-viper-pod");
    if (!refs.matriarchPod) refs.matriarchPod = safeBlock("restored-mind-neoplasm-matriarch-pod");
    if (!refs.leviathanPod) refs.leviathanPod = safeBlock("restored-mind-neoplasm-leviathan-pod");
    if (!refs.riftPod) refs.riftPod = safeBlock("restored-mind-neoplasm-rift-pod");
    if (!refs.infectorPod) refs.infectorPod = safeBlock("restored-mind-neoplasm-infector-pod");
    if (!refs.ramPod) refs.ramPod = safeBlock("restored-mind-neoplasm-ram-pod");
    if (!refs.waspPod) refs.waspPod = safeBlock("restored-mind-neoplasm-wasp-pod");
    if (!refs.colossusPod) refs.colossusPod = safeBlock("restored-mind-neoplasm-colossus-pod");
    if (!refs.weaverPod) refs.weaverPod = safeBlock("restored-mind-neoplasm-weaver-pod");
    if (!refs.lurkerPod) refs.lurkerPod = safeBlock("restored-mind-neoplasm-lurker-pod");
    if (!refs.dropLauncherBlock) refs.dropLauncherBlock = safeBlock("restored-mind-neoplasm-drop-launcher");
    if (!refs.dropHuskBlock) refs.dropHuskBlock = safeBlock("restored-mind-neoplasm-drop-husk");

    if (!refs.pylonBlock) refs.pylonBlock = safeBlock("restored-mind-quarantine-pylon");
    if (!refs.wallBlock) refs.wallBlock = safeBlock("restored-mind-bio-containment-wall");
    if (!refs.wallLargeBlock) refs.wallLargeBlock = safeBlock("restored-mind-bio-containment-wall-large");
    if (!refs.cryoDomeBlock) refs.cryoDomeBlock = safeBlock("restored-mind-cryo-dome");
    if (!refs.scannerBlock) refs.scannerBlock = safeBlock("restored-mind-quarantine-scanner");
    if (!refs.orbitalBeaconBlock) refs.orbitalBeaconBlock = safeBlock("restored-mind-orbital-sterilizer");
    if (!refs.antigenLabBlock) refs.antigenLabBlock = safeBlock("restored-mind-antigen-synthesizer");
    if (!refs.skyguardBlock) refs.skyguardBlock = safeBlock("restored-mind-skyguard-flak");
    if (!refs.naniteDispenserBlock) refs.naniteDispenserBlock = safeBlock("restored-mind-nanite-dispenser");

    if (!refs.miteUnit) refs.miteUnit = safeUnit("restored-mind-blight-mite");
    if (!refs.viperUnit) refs.viperUnit = safeUnit("restored-mind-viper-siphon");
    if (!refs.matriarchUnit) refs.matriarchUnit = safeUnit("restored-mind-spore-matriarch");
    if (!refs.leviathanUnit) refs.leviathanUnit = safeUnit("restored-mind-abyssal-leviathan");
    if (!refs.riftSovereignUnit) refs.riftSovereignUnit = safeUnit("restored-mind-rift-sovereign");
    if (!refs.infectorUnit) refs.infectorUnit = safeUnit("restored-mind-spore-infector");
    if (!refs.ramUnit) refs.ramUnit = safeUnit("restored-mind-carrion-ram");
    if (!refs.waspUnit) refs.waspUnit = safeUnit("restored-mind-blight-wasp");
    if (!refs.colossusUnit) refs.colossusUnit = safeUnit("restored-mind-plague-colossus");
    if (!refs.weaverUnit) refs.weaverUnit = safeUnit("restored-mind-brood-weaver");
    if (!refs.lurkerUnit) refs.lurkerUnit = safeUnit("restored-mind-spore-lurker");
    if (!refs.scavengerUnit) refs.scavengerUnit = safeUnit("restored-mind-spore-scavenger");
    if (!refs.vesicleUnit) refs.vesicleUnit = safeUnit("restored-mind-vesicle");
    if (!refs.larvaUnit) refs.larvaUnit = safeUnit("restored-mind-neoplasm-larva");
    if (!refs.sterilizerDroneUnit) refs.sterilizerDroneUnit = safeUnit("restored-mind-sterilizer-drone");
    if (!refs.cleanserTankUnit) refs.cleanserTankUnit = safeUnit("restored-mind-cleanser-tank");
    if (!refs.ashgatePurifierUnit) refs.ashgatePurifierUnit = safeUnit("restored-mind-ashgate-purifier");
    if (!refs.aegisSovereignUnit) refs.aegisSovereignUnit = safeUnit("restored-mind-aegis-sovereign");
    if (!refs.bulwarkWardenUnit) refs.bulwarkWardenUnit = safeUnit("restored-mind-bulwark-warden");
    if (!refs.cordonDroneUnit) refs.cordonDroneUnit = safeUnit("restored-mind-cordon-drone");
    if (!refs.naniteUnit) refs.naniteUnit = safeUnit("restored-mind-quarantine-nanite");
    if (!refs.naniteSwarmUnit) refs.naniteSwarmUnit = safeUnit("restored-mind-nanite-swarm");

    if (!refs.rotStatus) refs.rotStatus = safeStatus("restored-mind-bio-rot");
    if (!refs.sterileStatus) refs.sterileStatus = safeStatus("restored-mind-thermal-sterilized");
    if (!refs.frenzyStatus) refs.frenzyStatus = safeStatus("restored-mind-adrenal-frenzy");
    if (!refs.shockedStatus) refs.shockedStatus = safeStatus("restored-mind-bio-shocked");
    if (!refs.hematoDrainStatus) refs.hematoDrainStatus = safeStatus("restored-mind-hemato-drain");
    if (!refs.antigenPurgedStatus) refs.antigenPurgedStatus = safeStatus("restored-mind-antigen-purged");
    if (!refs.naniteDissolutionStatus) refs.naniteDissolutionStatus = safeStatus("restored-mind-nanite-dissolution");
    if (!refs.dormantSporesStatus) refs.dormantSporesStatus = safeStatus("restored-mind-dormant-spores");
    if (!refs.creepSurgeStatus) refs.creepSurgeStatus = safeStatus("restored-mind-creep-surge");
    if (!refs.creepMireStatus) refs.creepMireStatus = safeStatus("restored-mind-creep-mire");

    if (!refs.tierItems) {
        var t0 = [];
        var t1 = [];
        var t2 = [];
        var t3 = [];
        var map = {};

        function reg(list, tier, name) {
            var it = safeItem(name);
            if (it) {
                list.push(it);
                map[String(it.name)] = tier;
            }
        }

        // Tier 0: Base Biomass & Raw Minerals (all Erekir + Serpulo base ores including sand & scrap!)
        reg(t0, 0, "beryllium");
        reg(t0, 0, "copper");
        reg(t0, 0, "lead");
        reg(t0, 0, "sand");
        reg(t0, 0, "scrap");
        reg(t0, 0, "metaglass");

        // Tier 1: Carbon, Structural & Heavy Ores
        reg(t1, 1, "graphite");
        reg(t1, 1, "coal");
        reg(t1, 1, "titanium");
        reg(t1, 1, "silicon");
        reg(t1, 1, "plastanium");
        reg(t1, 1, "spore-pod");

        // Tier 2: Energetic Bio-Catalysts
        reg(t2, 2, "oxide");
        reg(t2, 2, "pyratite");
        reg(t2, 2, "blast-compound");
        reg(t2, 2, "dormant-cyst");

        // Tier 3: Apex Metals, Radioactive Ores & Exotic Alloys
        reg(t3, 3, "tungsten");
        reg(t3, 3, "thorium");
        reg(t3, 3, "carbide");
        reg(t3, 3, "surge-alloy");
        reg(t3, 3, "phase-fabric");
        reg(t3, 3, "fissile-matter");

        refs.tierItems = [t0, t1, t2, t3];
        refs.berylliumItem = safeItem("beryllium");
        refs.copperItem = safeItem("copper");
        refs.leadItem = safeItem("lead");
        refs.sandItem = safeItem("sand");
        refs.scrapItem = safeItem("scrap");
        refs.metaglassItem = safeItem("metaglass");
        refs.oxideItem = t2.length > 0 ? t2[0] : null;
        refs.graphiteItem = safeItem("graphite");
        refs.tungstenItem = safeItem("tungsten");
        refs.coalItem = safeItem("coal");
        refs.titaniumItem = safeItem("titanium");
        refs.siliconItem = safeItem("silicon");
        refs.plastaniumItem = safeItem("plastanium");
        refs.sporePodItem = safeItem("spore-pod");
        refs.pyratiteItem = safeItem("pyratite");
        refs.blastItem = safeItem("blast-compound");
        refs.dormantCystItem = safeItem("dormant-cyst");
        refs.thoriumItem = safeItem("thorium");
        refs.carbideItem = safeItem("carbide");
        refs.surgeItem = safeItem("surge-alloy");
        refs.phaseItem = safeItem("phase-fabric");
        refs.fissileItem = safeItem("fissile-matter");
        refs.canonicalTierItems = [
            refs.berylliumItem || (t0.length > 0 ? t0[0] : null),
            refs.graphiteItem || (t1.length > 0 ? t1[0] : null),
            refs.oxideItem || (t2.length > 0 ? t2[0] : null),
            refs.tungstenItem || (t3.length > 0 ? t3[0] : null)
        ];
        refs.itemTierMap = map;
    }

    refs.ready = true;
}

function getItemTier(item) {
    if (!item || !item.name || !refs.itemTierMap) return -1;
    var t = refs.itemTierMap[String(item.name)];
    return (typeof t === "number") ? t : -1;
}

function isPlayerContainmentBlock(block) {
    if (!block || !block.name) return false;
    return !!PLAYER_CONTAINMENT_BLOCKS[String(block.name)];
}

function isNeoplasmBioUnitName(nm) {
    if (!nm) return false;
    var s = String(nm);
    if (PLAYER_CONTAINMENT_UNITS[s]) return false;
    return s.indexOf("restored-mind-") === 0 || s === "renale" || s === "latum";
}

function isNeoplasmOrgan(block) {
    if (!block || !block.name) return false;
    var n = String(block.name);
    if (PLAYER_CONTAINMENT_BLOCKS[n]) return false;
    return n.indexOf("restored-mind-") === 0;
}

function isSpawnerBuild(b) {
    if (!b || !b.block) return false;
    if (b.block === refs.cordBlock || b.block === refs.oxideBlock || b.block === refs.drillBlock ||
        b.block === refs.storageSacBlock || b.block === refs.blightVentBlock ||
        b.block === refs.carbonDigestorBlock || b.block === refs.tungstenCalcifierBlock ||
        b.block === refs.hyperOxideBlock || b.block === refs.adrenalFermenterBlock ||
        b.block === refs.bioPumpBlock || b.block === refs.arkyicDigestorBlock ||
        b.block === refs.magmaSpitterBlock || b.block === refs.chitinBastionBlock ||
        b.block === refs.tendrilSnareBlock || b.block === refs.spineLanceBlock ||
        b.block === refs.aegisGlandBlock || b.block === refs.burrowMawBlock || b.block === refs.siphonMawBlock || b.block === refs.mineBlock ||
        b.block === refs.mortarBlock || b.block === refs.bloomBlock ||
        b.block === refs.flakPolypBlock || b.block === refs.sporeHowitzerBlock ||
        b.block === refs.acidSprayerBlock || b.block === refs.carapaceGateBlock || b.block === refs.sporeBeaconBlock ||
        b.block === refs.dropLauncherBlock || b.block === refs.dropHuskBlock ||
        b.block === refs.payloadDriverBlock || b.block === refs.bioLoaderBlock ||
        b.block === refs.bioUnloaderBlock || b.block === refs.bioConveyorBlock ||
        b.block === refs.bioRouterBlock || b.block === refs.payloadLoaderBlock ||
        b.block === refs.payloadUnloaderBlock || b.block === refs.payloadCatapultBlock) return false;
    try {
        if (b.block.spawn != null) return true;
    } catch (e) {
        // Fallback below
    }
    var n = String(b.block.name || "");
    if (n.indexOf("restored-mind-infested-") === 0) return false;
    return n.indexOf("spawner") >= 0 || n.indexOf("-pod") >= 0 || n.indexOf("turret-placeholder1") >= 0;
}

function getSpawnerReq(block) {
    if (!block || !block.name) return [0, 0, 0, 0];
    var key = String(block.name);
    if (refs.spawnerReqCache[key]) return refs.spawnerReqCache[key];

    var req = [0, 0, 0, 0];
    try {
        var consArr = block.consumers;
        if (consArr && consArr.length > 0) {
            for (var i = 0; i < consArr.length; i++) {
                var c = consArr[i];
                if (!c || !c.items || !c.items.length) continue;
                for (var j = 0; j < c.items.length; j++) {
                    var st = c.items[j];
                    if (!st || !st.item) continue;
                    var t = getItemTier(st.item);
                    if (t >= 0 && t < 4) req[t] += (st.amount || 1);
                }
            }
        }
        // Fallback: inspect consumeBuilder Seq if consumers array wasn't populated yet
        if (req[0] === 0 && req[1] === 0 && req[2] === 0 && req[3] === 0 && block.consumeBuilder && typeof block.consumeBuilder.size === "number") {
            for (var bi = 0; bi < block.consumeBuilder.size; bi++) {
                var cb = block.consumeBuilder.get(bi);
                if (!cb || !cb.items || !cb.items.length) continue;
                for (var bj = 0; bj < cb.items.length; bj++) {
                    var bst = cb.items[bj];
                    if (!bst || !bst.item) continue;
                    var bt = getItemTier(bst.item);
                    if (bt >= 0 && bt < 4) req[bt] += (bst.amount || 1);
                }
            }
        }
    } catch (e) {
        // Ignore
    }
    if (req[0] > 0 || req[1] > 0 || req[2] > 0 || req[3] > 0) {
        refs.spawnerReqCache[key] = req;
    }
    return req;
}

function getCanonicalTierItem(tier) {
    if (!refs.canonicalTierItems || tier < 0 || tier > 3) return null;
    return refs.canonicalTierItems[tier] || null;
}

function countBuildingTier(b, tier) {
    if (!b || !b.items || !refs.tierItems || tier < 0 || tier > 3) return 0;
    var list = refs.tierItems[tier];
    var sum = 0;
    for (var i = 0; i < list.length; i++) {
        sum += b.items.get(list[i]);
    }
    return sum;
}

function consumeBuildingTier(b, tier, amount) {
    if (!b || !b.items || !refs.tierItems || tier < 0 || tier > 3 || amount <= 0) return 0;
    var list = refs.tierItems[tier];
    var rem = amount;
    var removed = 0;
    for (var i = 0; i < list.length && rem > 0; i++) {
        var it = list[i];
        var avail = b.items.get(it);
        if (avail > 0) {
            var take = Math.min(avail, rem);
            b.items.remove(it, take);
            rem -= take;
            removed += take;
        }
    }
    return removed;
}

function detectPumpLiquidName(pumpBuild) {
    if (!pumpBuild) return null;
    try {
        if (pumpBuild.liquids && pumpBuild.liquids.currentAmount() > 0.25) {
            var cur = pumpBuild.liquids.current();
            if (cur && cur.name) return String(cur.name);
        }
    } catch (e1) {}
    try {
        if (pumpBuild.tile) {
            var cx = pumpBuild.tile.x;
            var cy = pumpBuild.tile.y;
            for (var dx = 0; dx <= 1; dx++) {
                for (var dy = 0; dy <= 1; dy++) {
                    var t = Vars.world.tile(cx + dx, cy + dy);
                    if (t && t.floor && t.floor() && t.floor().liquidDrop && t.floor().liquidDrop.name) {
                        return String(t.floor().liquidDrop.name);
                    }
                }
            }
        }
    } catch (e2) {}
    return null;
}

function getDrillOreTier(drillBuild) {
    if (!drillBuild) return -1;
    try {
        if (drillBuild.dominantItem) {
            var dt = getItemTier(drillBuild.dominantItem);
            if (dt >= 0) return dt;
        }
    } catch (e) {
        // Fallback
    }
    try {
        if (drillBuild.items && drillBuild.items.any()) {
            var it = drillBuild.items.first();
            var itT = getItemTier(it);
            if (itT >= 0) return itT;
        }
    } catch (e2) {
        // Fallback
    }
    // Scan 2x2 drill footprint floor drops & adjacent wall drops (catches sand, scrap, and wall ores!)
    try {
        if (drillBuild.tile && Vars.world) {
            var cx = drillBuild.tile.x;
            var cy = drillBuild.tile.y;
            var bestT = -1;
            for (var dx = 0; dx <= 1; dx++) {
                for (var dy = 0; dy <= 1; dy++) {
                    var t = Vars.world.tile(cx + dx, cy + dy);
                    if (!t) continue;
                    var drp = t.drop();
                    if (drp) {
                        var ft = getItemTier(drp);
                        if (ft > bestT) bestT = ft;
                    }
                }
            }
            if (bestT >= 0) return bestT;
            var perim = [
                [cx, cy - 1], [cx + 1, cy - 1], [cx, cy + 2], [cx + 1, cy + 2],
                [cx - 1, cy], [cx - 1, cy + 1], [cx + 2, cy], [cx + 2, cy + 1]
            ];
            for (var pi = 0; pi < perim.length; pi++) {
                var wt = Vars.world.tile(perim[pi][0], perim[pi][1]);
                if (!wt || !wt.solid()) continue;
                var wd = wt.wallDrop();
                if (wd) {
                    var wtt = getItemTier(wd);
                    if (wtt > bestT) bestT = wtt;
                }
            }
            if (bestT >= 0) return bestT;
        }
    } catch (e3) {}
    return -1;
}


// Android-safe Java reflection bridge for classicMod classes (loaded via DexClassLoader)
var javaBridge = {
    resolved: false,
    mgrObj: null,
    mgrClass: null,
    rUnitsObj: null,
    rUnitsClass: null,
    cautMap: null,
    mGet: null,
    mAdrenal: null,
    mChargeAdrenal: null,
    mCauterizeTile: null,
    mGetCautTiles: null,
    mUseColonyAI: null,
    mGetGroundThreat: null,
    mGetAirThreat: null,
    mAddGroundThreat: null,
    mAddAirThreat: null,
    mAddGroundThreat5: null,
    mAddAirThreat5: null,
    mJsInvoke: null,
    mGetGridW: null,
    mGetGridH: null,
    mGetCellShift: null,
    mSetJsPreSaveHook: null,
    mSetJsSaveBlob: null,
    mConsumePendingJsLoadBlob: null,
    settingsClass: null,
    rvarsClass: null,
    fxSporeHatch: null,
    fxAdrenalPulse: null,
    fxMortarSplat: null
};

function loadClassicClass(fullName) {
    try {
        if (Vars.mods && Vars.mods.mainLoader) {
            return java.lang.Class.forName(fullName, true, Vars.mods.mainLoader());
        }
    } catch (e1) {
        // Fallback below
    }
    try {
        if (Vars.mods && Vars.mods.getMod) {
            var m = Vars.mods.getMod("restored-mind");
            if (m && m.loader) {
                return java.lang.Class.forName(fullName, true, m.loader);
            }
        }
    } catch (e2) {
        // Fallback below
    }
    try {
        return java.lang.Class.forName(fullName);
    } catch (e3) {
        return null;
    }
}

function findStaticMethod(cls, name, argCount) {
    if (!cls) return null;
    try {
        var methods = cls.getMethods();
        for (var i = 0; i < methods.length; i++) {
            var m = methods[i];
            if (String(m.getName()) === name && m.getParameterTypes().length === argCount) {
                return m;
            }
        }
    } catch (e) {
        // Ignore
    }
    return null;
}

function ensureJavaBridge() {
    if (javaBridge.resolved) return;
    javaBridge.resolved = true;

    // 1. Try direct Rhino Packages reference first (Desktop / Rhino with mod loader)
    try {
        var directMgr = Packages.classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager;
        if (directMgr && typeof directMgr.get === "function") {
            javaBridge.mgrObj = directMgr;
        }
    } catch (e1) {}

    try {
        var directRU = Packages.classicMod.content.RUnitTypes;
        if (directRU && typeof directRU.useColonyAI === "function") {
            javaBridge.rUnitsObj = directRU;
        }
    } catch (e2) {}

    // 2. Always resolve via DexClassLoader reflection as Android-safe fallback
    if (!javaBridge.mgrObj) {
        var mc = loadClassicClass("classicMod.library.blocks.neoplasiaBlocks.NeoplasmColonyManager");
        if (mc) {
            javaBridge.mgrClass = mc;
            javaBridge.mGet = findStaticMethod(mc, "get", 1);
            javaBridge.mAdrenal = findStaticMethod(mc, "isAdrenalActive", 1);
            javaBridge.mChargeAdrenal = findStaticMethod(mc, "chargeAdrenal", 2);
            javaBridge.mCauterizeTile = findStaticMethod(mc, "cauterizeTile", 3);
            javaBridge.mGetCautTiles = findStaticMethod(mc, "getCauterizedTiles", 0);
            javaBridge.mGetGroundThreat = findStaticMethod(mc, "getGroundThreat", 3);
            javaBridge.mGetAirThreat = findStaticMethod(mc, "getAirThreat", 3);
            javaBridge.mAddGroundThreat = findStaticMethod(mc, "addGroundThreat", 4);
            javaBridge.mAddAirThreat = findStaticMethod(mc, "addAirThreat", 4);
            javaBridge.mAddGroundThreat5 = findStaticMethod(mc, "addGroundThreat", 5);
            javaBridge.mAddAirThreat5 = findStaticMethod(mc, "addAirThreat", 5);
            javaBridge.mJsInvoke = findStaticMethod(mc, "jsInvoke", 6);
            javaBridge.mGetGridW = findStaticMethod(mc, "getGridW", 0);
            javaBridge.mGetGridH = findStaticMethod(mc, "getGridH", 0);
            javaBridge.mGetCellShift = findStaticMethod(mc, "getCellShift", 0);
            javaBridge.mSetJsPreSaveHook = findStaticMethod(mc, "setJsPreSaveHook", 1);
            javaBridge.mSetJsSaveBlob = findStaticMethod(mc, "setJsSaveBlob", 1);
            javaBridge.mConsumePendingJsLoadBlob = findStaticMethod(mc, "consumePendingJsLoadBlob", 0);
        }
    }
    try {
        javaBridge.settingsClass = loadClassicClass("classicMod.content.NeoplasmSettings");
    } catch (eSetCls) {}
    try {
        javaBridge.rvarsClass = loadClassicClass("classicMod.content.RVars");
    } catch (eRvCls) {}

    // Cache direct IntFloatMap reference ONCE for O(1) zero-reflection tile checks!
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.getCauterizedTiles === "function") {
            javaBridge.cautMap = javaBridge.mgrObj.getCauterizedTiles();
        } else if (javaBridge.mGetCautTiles) {
            javaBridge.cautMap = invokeStatic(javaBridge.mGetCautTiles, []);
        }
    } catch (eMap) {
        javaBridge.cautMap = null;
    }

    if (!javaBridge.rUnitsObj) {
        var rc = loadClassicClass("classicMod.content.RUnitTypes");
        if (rc) {
            javaBridge.rUnitsClass = rc;
            javaBridge.mUseColonyAI = findStaticMethod(rc, "useColonyAI", 1);
        }
    }

    // Resolve native subtle RFx effects (sporeHatch & adrenalPulse) instead of reactor-explosion splat FX
    try {
        var rfxCls = loadClassicClass("classicMod.content.RFx");
        if (rfxCls) {
            try { javaBridge.fxSporeHatch = rfxCls.getField("sporeHatch").get(null); } catch (ef1) {}
            try { javaBridge.fxAdrenalPulse = rfxCls.getField("adrenalPulse").get(null); } catch (ef2) {}
            try { javaBridge.fxMortarSplat = rfxCls.getField("mortarSplat").get(null); } catch (ef3) {}
        }
    } catch (eRfx) {}
}

function getHatchEffect() {
    ensureJavaBridge();
    if (javaBridge.fxSporeHatch) return javaBridge.fxSporeHatch;
    if (typeof Fx !== "undefined" && Fx.neoplasiaSmoke) return Fx.neoplasiaSmoke;
    return null;
}

function getSplatEffect() {
    ensureJavaBridge();
    if (javaBridge.fxMortarSplat) return javaBridge.fxMortarSplat;
    if (typeof Fx !== "undefined" && Fx.hitBulletColor) return Fx.hitBulletColor;
    return null;
}

function getAdrenalEffect() {
    ensureJavaBridge();
    if (javaBridge.fxAdrenalPulse) return javaBridge.fxAdrenalPulse;
    if (typeof Fx !== "undefined" && Fx.neoplasiaSmoke) return Fx.neoplasiaSmoke;
    return null;
}

function unboxBool(val, fallback) {
    if (val === null || val === undefined) return fallback;
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val !== 0;
    try {
        if (typeof val.booleanValue === "function") return !!val.booleanValue();
    } catch (e) {}
    return !!val;
}

function unboxNum(val, fallback) {
    if (val === null || val === undefined) return fallback;
    if (typeof val === "number") return isFinite(val) ? val : fallback;
    try {
        if (typeof val.doubleValue === "function") {
            var d = val.doubleValue();
            return isFinite(d) ? d : fallback;
        }
    } catch (e) {}
    var n = Number(val);
    return isFinite(n) ? n : fallback;
}

function invokeStatic(method, args) {
    if (!method) return null;
    try {
        return method.invoke(null, args);
    } catch (e) {
        return null;
    }
}

function invokeMgrOp(op, a0, a1, a2, a3, a4) {
    if (!javaBridge.mJsInvoke) return null;
    return invokeStatic(javaBridge.mJsInvoke, [op, a0, a1, a2, a3, a4]);
}

function setRallyPhase(team, phase, mustered, targetSize) {
    if (!team) return;
    ensureJavaBridge();
    invokeMgrOp("setRallyPhase", team, String(phase || ""), Math.max(0, Math.floor(mustered || 0)), Math.max(0, Math.floor(targetSize || 0)), null);
}

function setIntelAlert(team, text) {
    if (!team) return;
    ensureJavaBridge();
    invokeMgrOp("setIntelAlert", team, String(text || ""), null, null, null);
}

function setColonySanctuary(team, sx, sy) {
    if (!team) return;
    ensureJavaBridge();
    invokeMgrOp("setSanctuary", team, Number(sx || -1), Number(sy || -1), null, null);
}

function setColonyBreach(team, bx, by, expireTick) {
    if (!team) return;
    ensureJavaBridge();
    invokeMgrOp("setBreach", team, Number(bx || -1), Number(by || -1), Number(expireTick || 0), null);
}

function chargeAdrenal(team, amount) {
    if (!team) return;
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.chargeAdrenal === "function") {
            javaBridge.mgrObj.chargeAdrenal(team, amount);
            return;
        }
        if (javaBridge.mJsInvoke) {
            invokeMgrOp("chargeAdrenal", team, amount, null, null, null);
            return;
        }
        if (javaBridge.mChargeAdrenal) {
            invokeStatic(javaBridge.mChargeAdrenal, [team, java.lang.Float.valueOf(amount)]);
        }
    } catch (e) {}
}

function cauterizeTile(tx, ty, duration) {
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.cauterizeTile === "function") {
            javaBridge.mgrObj.cauterizeTile(tx | 0, ty | 0, duration);
            return;
        }
        if (javaBridge.mJsInvoke) {
            invokeMgrOp("cauterizeTile", tx | 0, ty | 0, duration, null, null);
            return;
        }
        if (javaBridge.mCauterizeTile) {
            invokeStatic(javaBridge.mCauterizeTile, [
                java.lang.Integer.valueOf(tx | 0),
                java.lang.Integer.valueOf(ty | 0),
                java.lang.Float.valueOf(duration)
            ]);
        }
    } catch (e) {}
}

function isDeathAvoidanceEnabled() {
    ensureJavaBridge();
    try {
        if (javaBridge.settingsClass) {
            var val = javaBridge.settingsClass.getField("globalDeathAvoidance").get(null);
            return unboxBool(val, true);
        }
    } catch (e1) {}
    try {
        if (typeof Packages !== "undefined" && Packages.classicMod && Packages.classicMod.content &&
            Packages.classicMod.content.NeoplasmSettings) {
            var raw = Packages.classicMod.content.NeoplasmSettings.globalDeathAvoidance;
            if (typeof raw === "boolean") return raw;
        }
    } catch (e2) {}
    return true;
}

function getColonyStateObj(team) {
    if (!team) return null;
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.get === "function") {
            return javaBridge.mgrObj.get(team);
        }
        if (javaBridge.mGet) {
            return invokeStatic(javaBridge.mGet, [team]);
        }
    } catch (e) {}
    return null;
}

function getThreatGridMeta() {
    ensureJavaBridge();
    var gw = 1;
    var gh = 1;
    var shift = 2;
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.getGridW === "function") {
            gw = javaBridge.mgrObj.getGridW() | 0;
            gh = javaBridge.mgrObj.getGridH() | 0;
            if (typeof javaBridge.mgrObj.getCellShift === "function") {
                shift = javaBridge.mgrObj.getCellShift() | 0;
            }
            return { gridW: Math.max(1, gw), gridH: Math.max(1, gh), cellShift: shift };
        }
        if (javaBridge.mGetGridW && javaBridge.mGetGridH) {
            var rw = invokeStatic(javaBridge.mGetGridW, []);
            var rh = invokeStatic(javaBridge.mGetGridH, []);
            if (rw != null) gw = unboxNum(rw, gw) | 0;
            if (rh != null) gh = unboxNum(rh, gh) | 0;
            if (javaBridge.mGetCellShift) {
                var rs = invokeStatic(javaBridge.mGetCellShift, []);
                if (rs != null) shift = unboxNum(rs, shift) | 0;
            }
        }
    } catch (e) {}
    return { gridW: Math.max(1, gw), gridH: Math.max(1, gh), cellShift: shift };
}

var threatInfoCache = {};

function getThreatGridInfo(team) {
    if (!team) return null;
    var tid = String(team.id);
    var cached = threatInfoCache[tid];
    if (cached && cached.state && cached.groundArr && cached.groundArr === cached.state.groundThreat) {
        return cached;
    }
    var st = getColonyStateObj(team);
    if (!st) return null;
    var meta = getThreatGridMeta();
    try {
        var out = {
            state: st,
            groundArr: st.groundThreat || null,
            airArr: st.airThreat || null,
            gridW: meta.gridW,
            gridH: meta.gridH,
            cellShift: meta.cellShift
        };
        if (out.groundArr && out.gridW > 1) threatInfoCache[tid] = out;
        return out;
    } catch (e) {
        return null;
    }
}

function getPathfinderCustomObj() {
    ensureJavaBridge();
    if (javaBridge.pfCustomObj) return javaBridge.pfCustomObj;
    try {
        if (javaBridge.rvarsClass) {
            var pf = javaBridge.rvarsClass.getField("pathfinderCustom").get(null);
            if (pf && typeof pf.markThreatDirty === "function") {
                javaBridge.pfCustomObj = pf;
                return pf;
            }
        }
    } catch (e1) {}
    try {
        if (typeof Packages !== "undefined" && Packages.classicMod && Packages.classicMod.content &&
            Packages.classicMod.content.RVars && Packages.classicMod.content.RVars.pathfinderCustom) {
            var pfc = Packages.classicMod.content.RVars.pathfinderCustom;
            if (typeof pfc.markThreatDirty === "function") {
                javaBridge.pfCustomObj = pfc;
                return pfc;
            }
        }
    } catch (e2) {}
    return null;
}

function markPathfinderThreatDirty(team) {
    if (!team) return;
    try {
        var pf = getPathfinderCustomObj();
        if (pf && typeof pf.markThreatDirty === "function") {
            pf.markThreatDirty(team);
        }
    } catch (e) {}
}

function markPathfinderThreatDirtyNow(team) {
    if (!team) return;
    try {
        var pf = getPathfinderCustomObj();
        if (pf) {
            if (typeof pf.markThreatDirtyNow === "function") {
                pf.markThreatDirtyNow(team);
            } else if (typeof pf.markThreatDirty === "function") {
                pf.markThreatDirty(team);
            }
        }
    } catch (e) {}
}

function getGroundThreat(team, tx, ty) {
    if (!team) return 0;
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.getGroundThreat === "function") {
            return Number(javaBridge.mgrObj.getGroundThreat(team, tx | 0, ty | 0)) || 0;
        }
        var info = getThreatGridInfo(team);
        if (info && info.groundArr) {
            var cx = (tx | 0) >> info.cellShift;
            var cy = (ty | 0) >> info.cellShift;
            if (cx >= 0 && cy >= 0 && cx < info.gridW && cy < info.gridH) {
                var idx = cy * info.gridW + cx;
                if (idx >= 0 && idx < info.groundArr.length) return Number(info.groundArr[idx]) || 0;
            }
            return 0;
        }
        if (javaBridge.mJsInvoke) {
            var rjG = invokeMgrOp("getGroundThreat", team, tx | 0, ty | 0, null, null);
            if (rjG != null) return unboxNum(rjG, 0);
        }
        if (javaBridge.mGetGroundThreat) {
            var r = invokeStatic(javaBridge.mGetGroundThreat, [
                team,
                java.lang.Integer.valueOf(tx | 0),
                java.lang.Integer.valueOf(ty | 0)
            ]);
            if (r != null) return unboxNum(r, 0);
        }
    } catch (e) {}
    return 0;
}

function getAirThreat(team, tx, ty) {
    if (!team) return 0;
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.getAirThreat === "function") {
            return Number(javaBridge.mgrObj.getAirThreat(team, tx | 0, ty | 0)) || 0;
        }
        var info = getThreatGridInfo(team);
        if (info && info.airArr) {
            var cx = (tx | 0) >> info.cellShift;
            var cy = (ty | 0) >> info.cellShift;
            if (cx >= 0 && cy >= 0 && cx < info.gridW && cy < info.gridH) {
                var idx = cy * info.gridW + cx;
                if (idx >= 0 && idx < info.airArr.length) return Number(info.airArr[idx]) || 0;
            }
            return 0;
        }
        if (javaBridge.mJsInvoke) {
            var rjA = invokeMgrOp("getAirThreat", team, tx | 0, ty | 0, null, null);
            if (rjA != null) return unboxNum(rjA, 0);
        }
        if (javaBridge.mGetAirThreat) {
            var r = invokeStatic(javaBridge.mGetAirThreat, [
                team,
                java.lang.Integer.valueOf(tx | 0),
                java.lang.Integer.valueOf(ty | 0)
            ]);
            if (r != null) return unboxNum(r, 0);
        }
    } catch (e) {}
    return 0;
}

function addGroundThreat(team, wx, wy, amount, radiusCells) {
    if (!team || amount <= 0) return;
    ensureJavaBridge();
    var hasRad = (typeof radiusCells === "number" && radiusCells >= 2);
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.addGroundThreat === "function") {
            if (hasRad) {
                javaBridge.mgrObj.addGroundThreat(team, wx, wy, amount, radiusCells | 0);
            } else {
                javaBridge.mgrObj.addGroundThreat(team, wx, wy, amount);
            }
            return;
        }
        if (javaBridge.mJsInvoke) {
            invokeMgrOp("addGroundThreat", team, wx, wy, amount, hasRad ? (radiusCells | 0) : null);
            return;
        }
        if (hasRad && javaBridge.mAddGroundThreat5) {
            invokeStatic(javaBridge.mAddGroundThreat5, [
                team,
                java.lang.Float.valueOf(wx),
                java.lang.Float.valueOf(wy),
                java.lang.Float.valueOf(amount),
                java.lang.Integer.valueOf(radiusCells | 0)
            ]);
            return;
        }
        if (javaBridge.mAddGroundThreat) {
            invokeStatic(javaBridge.mAddGroundThreat, [
                team,
                java.lang.Float.valueOf(wx),
                java.lang.Float.valueOf(wy),
                java.lang.Float.valueOf(amount)
            ]);
        }
    } catch (e) {}
}

function addAirThreat(team, wx, wy, amount, radiusCells) {
    if (!team || amount <= 0) return;
    ensureJavaBridge();
    var hasRad = (typeof radiusCells === "number" && radiusCells >= 2);
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.addAirThreat === "function") {
            if (hasRad) {
                javaBridge.mgrObj.addAirThreat(team, wx, wy, amount, radiusCells | 0);
            } else {
                javaBridge.mgrObj.addAirThreat(team, wx, wy, amount);
            }
            return;
        }
        if (javaBridge.mJsInvoke) {
            invokeMgrOp("addAirThreat", team, wx, wy, amount, hasRad ? (radiusCells | 0) : null);
            return;
        }
        if (hasRad && javaBridge.mAddAirThreat5) {
            invokeStatic(javaBridge.mAddAirThreat5, [
                team,
                java.lang.Float.valueOf(wx),
                java.lang.Float.valueOf(wy),
                java.lang.Float.valueOf(amount),
                java.lang.Integer.valueOf(radiusCells | 0)
            ]);
            return;
        }
        if (javaBridge.mAddAirThreat) {
            invokeStatic(javaBridge.mAddAirThreat, [
                team,
                java.lang.Float.valueOf(wx),
                java.lang.Float.valueOf(wy),
                java.lang.Float.valueOf(amount)
            ]);
        }
    } catch (e) {}
}

function carveThreatRadius(team, wx, wy, radiusCells, factor) {
    var info = getThreatGridInfo(team);
    if (!info) return false;
    var tx = Math.floor(wx / Vars.tilesize);
    var ty = Math.floor(wy / Vars.tilesize);
    var cx0 = tx >> info.cellShift;
    var cy0 = ty >> info.cellShift;
    var r = Math.max(1, radiusCells | 0);
    var r2 = r * r;
    var gw = info.gridW;
    var gh = info.gridH;
    var gArr = info.groundArr;
    var aArr = info.airArr;
    var carvedAny = false;

    try {
        for (var dy = -r; dy <= r; dy++) {
            var cy = cy0 + dy;
            if (cy < 0 || cy >= gh) continue;
            for (var dx = -r; dx <= r; dx++) {
                var cx = cx0 + dx;
                if (cx < 0 || cx >= gw) continue;
                var d2 = dx * dx + dy * dy;
                if (d2 > r2) continue;
                var idx = cy * gw + cx;
                var blend = factor + (1.0 - factor) * (Math.sqrt(d2) / (r + 0.5)) * 0.45;
                if (gArr && idx < gArr.length && gArr[idx] > 0.05) {
                    var nv = gArr[idx] * blend;
                    gArr[idx] = nv < 0.05 ? 0 : nv;
                    carvedAny = true;
                }
                if (aArr && idx < aArr.length && aArr[idx] > 0.05) {
                    var av = aArr[idx] * blend;
                    aArr[idx] = av < 0.05 ? 0 : av;
                    carvedAny = true;
                }
            }
        }
    } catch (e) {}

    if (carvedAny) {
        markPathfinderThreatDirty(team);
    }
    return carvedAny;
}

function isTileCauterized(tx, ty) {
    var cm = javaBridge.cautMap;
    if (!cm) {
        if (!javaBridge.resolved) {
            ensureJavaBridge();
            cm = javaBridge.cautMap;
        }
        if (!cm) return false;
    }
    try {
        if (cm.size === 0) return false;
        var packed = ((tx & 0xFFFF) << 16) | (ty & 0xFFFF);
        var exp = cm.get(packed, -1.0);
        return exp > Time.time;
    } catch (e) {
        return false;
    }
}

function useColonyAI(u) {
    if (!u || !u.team) return false;
    ensureJavaBridge();
    try {
        if (javaBridge.rUnitsObj && typeof javaBridge.rUnitsObj.useColonyAI === "function") {
            return !!javaBridge.rUnitsObj.useColonyAI(u);
        }
        if (javaBridge.mUseColonyAI) {
            var res = invokeStatic(javaBridge.mUseColonyAI, [u]);
            if (res != null) return unboxBool(res, false);
        }
    } catch (e1) {}
    try {
        if (u.team.isAI && u.team.isAI()) return true;
    } catch (e2) {}
    return false;
}

function queryManagerTelemetry(team, fallbackHearts, fallbackOrgans) {
    var autoExpand = true;
    var adrenal = false;
    var stage = 0;

    if (fallbackHearts > 0) {
        if (fallbackHearts >= 4 || fallbackOrgans >= 140 || (fallbackHearts >= 3 && fallbackOrgans >= 110)) stage = 4;
        else if (fallbackHearts >= 3 || fallbackOrgans >= 85) stage = 3;
        else if (fallbackHearts >= 2 || fallbackOrgans >= 45) stage = 2;
        else if (fallbackOrgans >= 18) stage = 1;
    }

    ensureJavaBridge();
    try {
        var st = null;
        if (javaBridge.mgrObj) {
            st = javaBridge.mgrObj.get(team);
            if (typeof javaBridge.mgrObj.isAdrenalActive === "function") {
                adrenal = !!javaBridge.mgrObj.isAdrenalActive(team);
            }
        } else if (javaBridge.mgrClass) {
            st = invokeStatic(javaBridge.mGet, [team]);
            var adr = invokeStatic(javaBridge.mAdrenal, [team]);
            if (adr != null) adrenal = unboxBool(adr, false);
        }
        if (st) {
            if (typeof st.autoExpand === "boolean") autoExpand = st.autoExpand;
            if (typeof st.stage === "number" && st.stage > stage) stage = st.stage;
        var secProf = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
        if (secProf && typeof secProf.maxStage === "number" && stage > secProf.maxStage) {
            stage = secProf.maxStage;
        }
        }
    } catch (e) {
        // Safe fallback to defaults computed above
    }

    return {
        autoExpand: autoExpand,
        adrenal: adrenal,
        stage: stage
    };
}

function computeAdaptiveInterval(totalOrgans) {
    if (totalOrgans >= 2200) return 2.65;
    if (totalOrgans >= 900) return 1.95;
    if (totalOrgans >= 250) return 1.35;
    return 0.85;
}

var lastRebuildTime = -9999;

function isEntityValid(e) {
    if (!e || e.dead) return false;
    try {
        if (typeof e.isValid === "function" && !e.isValid()) return false;
    } catch (eV) {}
    return true;
}

var scanCtx = null;
var cachedBuildScanCons = null;
var cachedUnitScanCons = null;

function getBuildScanCons() {
    if (cachedBuildScanCons) return cachedBuildScanCons;
    cachedBuildScanCons = cons(function(b) {
        if (!isEntityValid(b) || !b.block || !b.team) return;
        var ctx = scanCtx;
        var blk = b.block;
        if (blk === refs.pylonBlock) {
            if (b.efficiency === undefined || b.efficiency > 0.15) {
                ctx.pylons.push({ x: b.x, y: b.y, team: b.team, build: b });
            }
            return;
        }
        if (blk === refs.wallBlock || blk === refs.wallLargeBlock) {
            ctx.bulkheads.push(b);
            return;
        }
        if (blk === refs.cryoDomeBlock) {
            if (b.efficiency === undefined || b.efficiency > 0.15) ctx.cryoDomes.push(b);
            return;
        }
        if (blk === refs.orbitalBeaconBlock) {
            ctx.orbitalBeacons.push(b);
            return;
        }
        if (blk === refs.antigenLabBlock) {
            ctx.antigenLabs.push(b);
            return;
        }
        if (blk === refs.naniteDispenserBlock) {
            ctx.naniteDispensers.push(b);
            return;
        }
        if (blk === refs.skyguardBlock) {
            ctx.skyguards.push({ x: b.x, y: b.y, team: b.team, build: b });
            ctx.enemyTurrets.push({ x: b.x, y: b.y, team: b.team, build: b, range: 340, targetAir: true, targetGround: false });
            return;
        }
        if (blk === refs.scannerBlock) {
            if (b.efficiency === undefined || b.efficiency > 0.15) {
                ctx.scanners.push({ x: b.x, y: b.y, team: b.team, build: b });
            }
            return;
        }

        if (!isNeoplasmOrgan(blk)) {
            if (ASSIMILABLE_EREKIR_INDUSTRY[String(blk.name || "")]) {
                ctx.enemyIndustry.push(b);
                return;
            }
            if ((ctx.hasBaseTurretCls && blk instanceof BaseTurret) || (ctx.hasTurretCls && blk instanceof Turret)) {
                var tGround = true;
                var tAir = true;
                var rng = 160;
                try {
                    if (typeof blk.targetGround === "boolean") tGround = blk.targetGround;
                    if (typeof blk.targetAir === "boolean") tAir = blk.targetAir;
                    if (typeof blk.range === "number" && blk.range > 20) rng = blk.range;
                } catch (eTr) {}
                ctx.enemyTurrets.push({
                    build: b, x: b.x, y: b.y, team: b.team,
                    range: rng, targetGround: tGround, targetAir: tAir
                });
            }
            return;
        }

        ctx.totalOrgans++;
        ctx.allNeo.push(b);
        var blkNameStr = String(blk.name || "");
        if (blkNameStr.indexOf("restored-mind-infested-") === 0) {
            if ((ctx.hasBaseTurretCls && blk instanceof BaseTurret) || (ctx.hasTurretCls && blk instanceof Turret)) {
                ctx.infestedTurrets.push(b);
            } else {
                ctx.infestedIndustry.push(b);
            }
        }

        if (blk === refs.leviathanPod || blk === refs.riftPod) {
            ctx.allLevPods.push(b);
            ctx.allT5Pods.push({ build: b, label: "Apex Leviathan Incubator" });
        } else if (blk === refs.palliumPod) {
            ctx.allT5Pods.push({ build: b, label: "T5 Pallium Incubator" });
        } else if (blk === refs.behemothPod) {
            ctx.allT5Pods.push({ build: b, label: "T5 Goliath Behemoth Incubator" });
        } else if (blk === refs.dropLauncherBlock) {
            ctx.allDropLaunchers.push(b);
        } else if (blk === refs.dropHuskBlock) {
            ctx.allDropHusks.push(b);
        } else if (blk === refs.payloadDriverBlock) {
            ctx.allPayloadDrivers.push(b);
        } else if (blk === refs.payloadCatapultBlock) {
            ctx.allPayloadCatapults.push(b);
        }

        var tid = String(b.team.id);
        if (!ctx.byTeam[tid]) {
            ctx.byTeam[tid] = {
                team: b.team,
                nodes: [],
                idMap: {}
            };
        }
        var entry = ctx.byTeam[tid];
        var idx = entry.nodes.length;
        entry.nodes.push(b);
        entry.idMap[b.id] = idx;
    });
    return cachedBuildScanCons;
}

var EREKIR_COMBAT_UNIT_NAMES = {
    "stell": true, "merui": true, "elude": true,
    "locus": true, "cleroi": true, "avert": true,
    "precept": true, "anthicus": true, "obviate": true,
    "vanquish": true, "tecta": true, "quell": true,
    "conquer": true, "collaris": true, "disrupt": true
};

function getUnitScanCons() {
    if (cachedUnitScanCons) return cachedUnitScanCons;
    cachedUnitScanCons = cons(function(u) {
        if (!isEntityValid(u) || !u.type || !u.team) return;
        var ctx = scanCtx;
        var ut = u.type;
        if (ut === refs.sterilizerDroneUnit) {
            ctx.sterilizerDrones.push(u);
            return;
        }
        if (ut === refs.aegisSovereignUnit) {
            ctx.sovereignFlagships.push(u);
            return;
        }
        if (ut === refs.bulwarkWardenUnit) {
            ctx.bulwarkWardens.push(u);
            return;
        }
        if (ut === refs.cordonDroneUnit) {
            ctx.cordonDrones.push(u);
            return;
        }
        if (ut === refs.naniteUnit) {
            ctx.quarantineNanites.push(u);
            return;
        }
        if (ut === refs.naniteSwarmUnit) {
            ctx.naniteSwarms.push(u);
            return;
        }
        if (ut === refs.cleanserTankUnit || ut === refs.ashgatePurifierUnit) {
            ctx.cleanserTanks.push(u);
            return;
        }
        var un = String(ut.name || "");
        if (isNeoplasmBioUnitName(un)) {
            ctx.bioUnits.push(u);
        } else {
            var ekKey = EREKIR_COMBAT_UNIT_NAMES[un] ? un : "";
            if (!ekKey) {
                var dIdx = un.lastIndexOf("-");
                if (dIdx >= 0 && EREKIR_COMBAT_UNIT_NAMES[un.substring(dIdx + 1)]) {
                    ekKey = un.substring(dIdx + 1);
                }
            }
            if (ekKey) ctx.erekirUnits.push(u);
        }

        var tid = String(u.team.id);
        var ac = ctx.apexCountsByTeam[tid];
        if (!ac) {
            ac = { mite: 0, viper: 0, matriarch: 0, leviathan: 0, rift: 0, infector: 0, ram: 0, wasp: 0, colossus: 0, weaver: 0, lurker: 0 };
            ctx.apexCountsByTeam[tid] = ac;
        }
        if (ut === refs.miteUnit) ac.mite++;
        else if (ut === refs.viperUnit) ac.viper++;
        else if (ut === refs.matriarchUnit) ac.matriarch++;
        else if (ut === refs.infectorUnit) ac.infector++;
        else if (ut === refs.ramUnit) ac.ram++;
        else if (ut === refs.waspUnit) ac.wasp++;
        else if (ut === refs.colossusUnit) ac.colossus++;
        else if (ut === refs.weaverUnit) ac.weaver++;
        else if (ut === refs.lurkerUnit) ac.lurker++;
        else if (ut === refs.leviathanUnit) {
            ac.leviathan++;
            ctx.liveLeviathans.push(u);
            ctx.liveT5Bosses.push(u);
        } else if (ut === refs.riftSovereignUnit) {
            ac.rift++;
            ctx.liveT5Bosses.push(u);
        } else if (ut === refs.palliumUnit || ut === refs.behemothUnit) {
            ctx.liveT5Bosses.push(u);
        }
    });
    return cachedUnitScanCons;
}

function rebuildSnapshot() {
    ensureRefs();
    if (!Groups || !Groups.build) return;
    lastRebuildTime = (typeof Time !== "undefined" && typeof Time.time === "number") ? Time.time : 0;

    var byTeam = {};
    var pylons = [];
    var bulkheads = [];
    var scanners = [];
    var cryoDomes = [];
    var orbitalBeacons = [];
    var antigenLabs = [];
    var skyguards = [];
    var naniteDispensers = [];
    var allNeo = [];
    var allLevPods = [];
    var allT5Pods = [];
    var allDropLaunchers = [];
    var allDropHusks = [];
    var allPayloadDrivers = [];
    var allPayloadCatapults = [];
    var enemyTurrets = [];
    var enemyIndustry = [];
    var infestedTurrets = [];
    var infestedIndustry = [];
    var apexCountsByTeam = {};
    var liveLeviathans = [];
    var liveT5Bosses = [];
    var bioUnits = [];
    var sterilizerDrones = [];
    var cleanserTanks = [];
    var sovereignFlagships = [];
    var bulwarkWardens = [];
    var cordonDrones = [];
    var quarantineNanites = [];
    var naniteSwarms = [];
    var erekirUnits = [];

    scanCtx = {
        byTeam: byTeam,
        pylons: pylons,
        bulkheads: bulkheads,
        scanners: scanners,
        cryoDomes: cryoDomes,
        orbitalBeacons: orbitalBeacons,
        antigenLabs: antigenLabs,
        skyguards: skyguards,
        naniteDispensers: naniteDispensers,
        allNeo: allNeo,
        allLevPods: allLevPods,
        allT5Pods: allT5Pods,
        allDropLaunchers: allDropLaunchers,
        allDropHusks: allDropHusks,
        allPayloadDrivers: allPayloadDrivers,
        allPayloadCatapults: allPayloadCatapults,
        enemyTurrets: enemyTurrets,
        enemyIndustry: enemyIndustry,
        infestedTurrets: infestedTurrets,
        infestedIndustry: infestedIndustry,
        apexCountsByTeam: apexCountsByTeam,
        liveLeviathans: liveLeviathans,
        liveT5Bosses: liveT5Bosses,
        bioUnits: bioUnits,
        sterilizerDrones: sterilizerDrones,
        cleanserTanks: cleanserTanks,
        sovereignFlagships: sovereignFlagships,
        bulwarkWardens: bulwarkWardens,
        cordonDrones: cordonDrones,
        quarantineNanites: quarantineNanites,
        naniteSwarms: naniteSwarms,
        erekirUnits: erekirUnits,
        totalOrgans: 0,
        hasBaseTurretCls: (typeof BaseTurret !== "undefined"),
        hasTurretCls: (typeof Turret !== "undefined")
    };

    // PASS 1: Single unified Groups.build scan (zero per-rebuild proxy allocation!)
    try {
        Groups.build.each(getBuildScanCons());
    } catch (e) {
        Log.err("[NeoplasmColony] Build scan error: " + e);
    }

    // PASS 2: Single Groups.unit scan (zero per-rebuild proxy allocation!)
    if (Groups.unit) {
        try {
            Groups.unit.each(getUnitScanCons());
        } catch (eU) {
            Log.err("[NeoplasmColony] Unit scan error: " + eU);
        }
    }
    var totalOrgans = scanCtx.totalOrgans;
    scanCtx = null;

    // PASS 3: Build adjacency graphs & connected components ONCE per Neoplasm team
    var teamsOut = {};
    var teamListOut = [];
    var primary = null;
    var bestPrimaryScore = -1;

    for (var tid in byTeam) {
        if (!Object.prototype.hasOwnProperty.call(byTeam, tid)) continue;
        var raw = byTeam[tid];
        var nodes = raw.nodes;
        var idMap = raw.idMap;
        var n = nodes.length;
        var adj = new Array(n);
        var isCord = new Array(n);

        for (var i = 0; i < n; i++) {
            var bld = nodes[i];
            isCord[i] = (bld.block === refs.cordBlock);

            // Self-heal desynced cord slots where current != null but items is empty
            if (isCord[i] && bld.items) {
                try {
                    if (bld.current != null && !bld.items.any()) {
                        bld.current = null;
                        bld.lastItemSource = null;
                    }
                } catch (eFix) {
                    // Ignore
                }
            }

            var nbList = [];
            try {
                if (bld.proximity) {
                    var psz = bld.proximity.size;
                    for (var p = 0; p < psz; p++) {
                        var nb = bld.proximity.get(p);
                        if (!nb || nb.dead) continue;
                        var nbIdx = idMap[nb.id];
                        if (nbIdx !== undefined) nbList.push(nbIdx);
                    }
                }
            } catch (eAdj) {
                // Ignore
            }
            adj[i] = nbList;
        }

        // Virtual vascular relay bridge: CausticSynapse / Spore Beacon / Aegis Gland / Burrow Maw
        // connect nearby same-team organs within 10 tiles so satellite drills/factories/spawners stay supplied!
        var relayIndices = [];
        for (var ri = 0; ri < n; ri++) {
            var rb = nodes[ri].block;
            if (rb === refs.synapseBlock || rb === refs.sporeBeaconBlock ||
                rb === refs.aegisGlandBlock || rb === refs.burrowMawBlock) {
                relayIndices.push(ri);
            }
        }
        if (relayIndices.length > 0 && n <= 1600) {
            var relR2 = (10 * Vars.tilesize) * (10 * Vars.tilesize);
            for (var r1 = 0; r1 < relayIndices.length; r1++) {
                var rIdx = relayIndices[r1];
                var rBuild = nodes[rIdx];
                for (var oi = 0; oi < n; oi++) {
                    if (oi === rIdx) continue;
                    var ob = nodes[oi];
                    var rdx = ob.x - rBuild.x;
                    var rdy = ob.y - rBuild.y;
                    if (rdx * rdx + rdy * rdy <= relR2) {
                        var foundLink = false;
                        var rAdj = adj[rIdx];
                        for (var rk = 0; rk < rAdj.length; rk++) {
                            if (rAdj[rk] === oi) { foundLink = true; break; }
                        }
                        if (!foundLink) {
                            rAdj.push(oi);
                            adj[oi].push(rIdx);
                        }
                    }
                }
            }
        }

        // Partition into connected components
        var visited = new Array(n);
        for (var v = 0; v < n; v++) visited[v] = false;

        var components = [];
        var tHearts = 0;
        var tMitePods = 0;
        var tViperPods = 0;
        var tMatriarchPods = 0;
        var tLeviathanPods = 0;
        var tRiftPods = 0;
        var tInfectorPods = 0;
        var tRamPods = 0;
        var tWaspPods = 0;
        var tColossusPods = 0;
        var tWeaverPods = 0;
        var tLurkerPods = 0;
        var tBlightVents = 0;
        var tStorageSacs = 0;

        for (var start = 0; start < n; start++) {
            if (visited[start]) continue;
            var compIndices = [];
            var q = [start];
            visited[start] = true;
            var head = 0;

            while (head < q.length) {
                var cur = q[head++];
                compIndices.push(cur);
                var nbs = adj[cur];
                for (var k = 0; k < nbs.length; k++) {
                    var nxt = nbs[k];
                    if (!visited[nxt]) {
                        visited[nxt] = true;
                        q.push(nxt);
                    }
                }
            }

            var comp = {
                indices: compIndices,
                size: compIndices.length,
                hearts: [],
                cords: [],
                drills: [],
                drillsByTier: [0, 0, 0, 0],
                baseDrills: [],
                heavyDrills: [],
                apexDrills: [],
                oxideVats: [],
                hyperOxides: [],
                carbonDigestors: [],
                tungstenCalcifiers: [],
                adrenalFermenters: [],
                dropLaunchers: [],
                dropHusks: [],
                infestedProducers: [],
                storageSacs: [],
                payloadDrivers: [],
                bioLoaders: [],
                bioUnloaders: [],
                payloadLoaders: [],
                payloadUnloaders: [],
                payloadCatapults: [],
                bioPumps: [],
                arkyicDigestors: [],
                magmaSpitters: [],
                pumpedLiquids: { arkycite: 0, slag: 0, water: 0, oil: 0 },
                synapses: [],
                carapaces: [],
                chitinBastions: [],
                tendrilSnares: [],
                spineLances: [],
                aegisGlands: [],
                burrowMaws: [],
                siphonMaws: [],
                flakPolyps: [],
                sporeHowitzers: [],
                acidSprayers: [],
                carapaceGates: [],
                sporeBeacons: [],
                mines: [],
                mortars: [],
                blightVents: [],
                leviathanPods: [],
                riftPods: [],
                spawnerBuilds: [],
                heavySpawners: 0,
                oxideSpawners: 0,
                apexSpawners: 0,
                centerX: 0,
                centerY: 0
            };

            var sumX = 0;
            var sumY = 0;
            var cntPos = 0;

            for (var j = 0; j < compIndices.length; j++) {
                var cIdx = compIndices[j];
                var b = nodes[cIdx];
                if (b.tile) {
                    sumX += b.tile.x;
                    sumY += b.tile.y;
                    cntPos++;
                }

                var blk = b.block;
                if (blk === refs.heartBlock) {
                    comp.hearts.push(b);
                    tHearts++;
                } else if (blk === refs.cordBlock) {
                    if (b.tile) comp.cords.push({ x: b.tile.x, y: b.tile.y, idx: cIdx, build: b });
                } else if (blk === refs.drillBlock) {
                    var dt = getDrillOreTier(b);
                    comp.drills.push({ idx: cIdx, build: b, tier: dt });
                    if (dt >= 0 && dt < 4) comp.drillsByTier[dt]++;
                    if (dt === 0) comp.baseDrills.push(b);
                    else if (dt === 1) comp.heavyDrills.push(b);
                    else if (dt === 3) comp.apexDrills.push(b);
                } else if (blk === refs.oxideBlock) {
                    comp.oxideVats.push({ idx: cIdx, build: b });
                } else if (blk === refs.hyperOxideBlock) {
                    comp.oxideVats.push({ idx: cIdx, build: b, isHyper: true });
                    comp.hyperOxides.push({ idx: cIdx, build: b });
                } else if (blk === refs.carbonDigestorBlock) {
                    comp.carbonDigestors.push({ idx: cIdx, build: b });
                } else if (blk === refs.tungstenCalcifierBlock) {
                    comp.tungstenCalcifiers.push({ idx: cIdx, build: b });
                } else if (blk === refs.adrenalFermenterBlock) {
                    comp.adrenalFermenters.push({ idx: cIdx, build: b });
                } else if (blk === refs.dropLauncherBlock) {
                    comp.dropLaunchers.push({ idx: cIdx, build: b });
                } else if (blk === refs.dropHuskBlock) {
                    comp.dropHusks.push(b);
                } else if (blk && blk.name && (String(blk.name) === "restored-mind-infested-arc-furnace" ||
                    String(blk.name) === "restored-mind-infested-oxidation-chamber" ||
                    String(blk.name) === "restored-mind-infested-pyrolysis-generator")) {
                    comp.infestedProducers.push({ idx: cIdx, build: b });
                } else if (blk === refs.storageSacBlock) {
                    comp.storageSacs.push({ idx: cIdx, build: b });
                    tStorageSacs++;
                } else if (blk === refs.payloadDriverBlock) {
                    comp.payloadDrivers.push({ idx: cIdx, build: b });
                } else if (blk === refs.bioLoaderBlock) {
                    comp.bioLoaders.push(b);
                } else if (blk === refs.bioUnloaderBlock) {
                    comp.bioUnloaders.push(b);
                } else if (blk === refs.payloadLoaderBlock) {
                    comp.payloadLoaders.push({ idx: cIdx, build: b });
                } else if (blk === refs.payloadUnloaderBlock) {
                    comp.payloadUnloaders.push({ idx: cIdx, build: b });
                } else if (blk === refs.payloadCatapultBlock) {
                    comp.payloadCatapults.push({ idx: cIdx, build: b });
                } else if (blk === refs.synapseBlock) {
                    comp.synapses.push(b);
                } else if (blk === refs.carapaceBlock) {
                    comp.carapaces.push(b);
                } else if (blk === refs.blightVentBlock) {
                    comp.blightVents.push(b);
                    tBlightVents++;
                } else if (blk === refs.bioPumpBlock) {
                    var pLiqName = detectPumpLiquidName(b);
                    comp.bioPumps.push({ idx: cIdx, build: b, liquidName: pLiqName });
                    if (pLiqName === "arkycite") comp.pumpedLiquids.arkycite++;
                    else if (pLiqName === "slag") comp.pumpedLiquids.slag++;
                    else if (pLiqName === "water") comp.pumpedLiquids.water++;
                    else if (pLiqName === "oil") comp.pumpedLiquids.oil++;
                } else if (blk === refs.arkyicDigestorBlock) {
                    comp.arkyicDigestors.push({ idx: cIdx, build: b });
                } else if (blk === refs.magmaSpitterBlock) {
                    comp.magmaSpitters.push({ idx: cIdx, build: b });
                } else if (blk === refs.chitinBastionBlock) {
                    comp.chitinBastions.push(b);
                } else if (blk === refs.tendrilSnareBlock) {
                    comp.tendrilSnares.push(b);
                } else if (blk === refs.spineLanceBlock) {
                    comp.spineLances.push(b);
                } else if (blk === refs.aegisGlandBlock) {
                    comp.aegisGlands.push(b);
                } else if (blk === refs.burrowMawBlock) {
                    comp.burrowMaws.push(b);
                } else if (blk === refs.siphonMawBlock) {
                    comp.siphonMaws.push(b);
                } else if (blk === refs.flakPolypBlock) {
                    comp.flakPolyps.push(b);
                } else if (blk === refs.sporeHowitzerBlock) {
                    comp.sporeHowitzers.push(b);
                } else if (blk === refs.acidSprayerBlock) {
                    comp.acidSprayers.push(b);
                } else if (blk === refs.carapaceGateBlock) {
                    comp.carapaceGates.push(b);
                } else if (blk === refs.sporeBeaconBlock) {
                    comp.sporeBeacons.push(b);
                } else if (blk === refs.mineBlock) {
                    comp.mines.push(b);
                } else if (blk === refs.mortarBlock) {
                    comp.mortars.push(b);
                } else if (isSpawnerBuild(b)) {
                    comp.spawnerBuilds.push({ idx: cIdx, build: b });
                    var req = getSpawnerReq(blk);
                    if (req[1] > 0) comp.heavySpawners++;
                    if (req[2] > 0) comp.oxideSpawners++;
                    if (req[3] > 0) comp.apexSpawners++;

                    if (blk === refs.mitePod) tMitePods++;
                    else if (blk === refs.viperPod) tViperPods++;
                    else if (blk === refs.matriarchPod) tMatriarchPods++;
                    else if (blk === refs.infectorPod) tInfectorPods++;
                    else if (blk === refs.ramPod) tRamPods++;
                    else if (blk === refs.waspPod) tWaspPods++;
                    else if (blk === refs.colossusPod) tColossusPods++;
                    else if (blk === refs.weaverPod) tWeaverPods++;
                    else if (blk === refs.lurkerPod) tLurkerPods++;
                    else if (blk === refs.leviathanPod) {
                        tLeviathanPods++;
                        comp.leviathanPods.push(b);
                    } else if (blk === refs.riftPod) {
                        tRiftPods++;
                        comp.riftPods.push(b);
                    }
                }
            }

            if (cntPos > 0) {
                comp.centerX = Math.round(sumX / cntPos);
                comp.centerY = Math.round(sumY / cntPos);
            }

            components.push(comp);
        }

        components.sort(function(a, b) {
            if (b.hearts.length !== a.hearts.length) return b.hearts.length - a.hearts.length;
            return b.size - a.size;
        });

        var tele = queryManagerTelemetry(raw.team, tHearts, n);
        var acTeam = apexCountsByTeam[tid] || { mite: 0, viper: 0, matriarch: 0, leviathan: 0, rift: 0, infector: 0, ram: 0, wasp: 0, colossus: 0, weaver: 0, lurker: 0 };

        var colObj = {
            team: raw.team,
            nodes: nodes,
            adj: adj,
            isCord: isCord,
            components: components,
            hearts: tHearts,
            organs: n,
            stage: tele.stage,
            autoExpand: tele.autoExpand,
            adrenal: tele.adrenal,
            mitePods: tMitePods,
            viperPods: tViperPods,
            matriarchPods: tMatriarchPods,
            leviathanPods: tLeviathanPods,
            riftPods: tRiftPods,
            infectorPods: tInfectorPods,
            ramPods: tRamPods,
            waspPods: tWaspPods,
            colossusPods: tColossusPods,
            weaverPods: tWeaverPods,
            lurkerPods: tLurkerPods,
            blightVents: tBlightVents,
            storageSacs: tStorageSacs,
            apexUnits: acTeam
        };

        teamsOut[tid] = colObj;
        teamListOut.push(colObj);

        if (tHearts > 0) {
            var pScore = tHearts * 120 + n;
            if (pScore > bestPrimaryScore) {
                bestPrimaryScore = pScore;
                primary = colObj;
            }
        }
    }

    snap.version++;
    snap.totalOrgans = totalOrgans;
    snap.currentInterval = computeAdaptiveInterval(totalOrgans);
    snap.teams = teamsOut;
    snap.teamList = teamListOut;
    snap.primaryColony = primary;
    snap.pylons = pylons;
    snap.bulkheads = bulkheads;
    snap.scanners = scanners;
    snap.cryoDomes = cryoDomes;
    snap.orbitalBeacons = orbitalBeacons;
    snap.antigenLabs = antigenLabs;
    snap.skyguards = skyguards;
    snap.naniteDispensers = naniteDispensers;
    snap.allNeoplasmBuilds = allNeo;
    snap.allLeviathanPods = allLevPods;
    snap.allT5Pods = allT5Pods;
    snap.allDropLaunchers = allDropLaunchers;
    snap.allDropHusks = allDropHusks;
    snap.allPayloadDrivers = allPayloadDrivers;
    snap.allPayloadCatapults = allPayloadCatapults;
    snap.liveLeviathans = liveLeviathans;
    snap.liveT5Bosses = liveT5Bosses;
    snap.enemyTurrets = enemyTurrets;
    snap.enemyIndustry = enemyIndustry;
    snap.infestedTurrets = infestedTurrets;
    snap.infestedIndustry = infestedIndustry;
    snap.bioUnits = bioUnits;
    snap.sterilizerDrones = sterilizerDrones;
    snap.cleanserTanks = cleanserTanks;
    snap.sovereignFlagships = sovereignFlagships;
    snap.bulwarkWardens = bulwarkWardens;
    snap.cordonDrones = cordonDrones;
    snap.quarantineNanites = quarantineNanites;
    snap.naniteSwarms = naniteSwarms;
    snap.erekirUnits = erekirUnits;
}

function updateSnapshot() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    snap.refreshAccum += Time.delta / 60.0;
    if (snap.refreshAccum >= snap.currentInterval) {
        snap.refreshAccum = 0;
        rebuildSnapshot();
    }
}

function getSnapshot() {
    if (snap.version === 0 && Vars.state.isPlaying()) {
        rebuildSnapshot();
    }
    return snap;
}

function forceRefresh() {
    var nowT = (typeof Time !== "undefined" && typeof Time.time === "number") ? Time.time : 0;
    if (snap.version > 0 && (nowT - lastRebuildTime) < 9.0) {
        return snap;
    }
    snap.refreshAccum = 0;
    rebuildSnapshot();
    return snap;
}

function registerSpawnedBioUnit(u) {
    if (!isEntityValid(u) || !u.type || !u.team) return;
    if (!snap || !snap.bioUnits) return;
    var un = String(u.type.name || "");
    if (!isNeoplasmBioUnitName(un)) return;
    if (snap.bioUnits.indexOf(u) !== -1) return;
    snap.bioUnits.push(u);
}

function resetWorld() {
    snap.version = 0;
    snap.totalOrgans = 0;
    snap.refreshAccum = 999;
    snap.currentInterval = 0.85;
    snap.teams = {};
    snap.teamList = [];
    snap.primaryColony = null;
    snap.pylons = [];
    snap.bulkheads = [];
    snap.scanners = [];
    snap.cryoDomes = [];
    snap.orbitalBeacons = [];
    snap.antigenLabs = [];
    snap.skyguards = [];
    snap.naniteDispensers = [];
    snap.allNeoplasmBuilds = [];
    snap.allLeviathanPods = [];
    snap.allT5Pods = [];
    snap.allDropLaunchers = [];
    snap.allDropHusks = [];
    snap.allPayloadDrivers = [];
    snap.allPayloadCatapults = [];
    snap.liveLeviathans = [];
    snap.liveT5Bosses = [];
    snap.enemyTurrets = [];
    snap.enemyIndustry = [];
    snap.infestedTurrets = [];
    snap.infestedIndustry = [];
    snap.bioUnits = [];
    snap.sterilizerDrones = [];
    snap.cleanserTanks = [];
    snap.sovereignFlagships = [];
    snap.bulwarkWardens = [];
    snap.cordonDrones = [];
    snap.quarantineNanites = [];
    snap.naniteSwarms = [];
    snap.erekirUnits = [];
    threatInfoCache = {};
    lastRebuildTime = -9999;
}


function getTeamBioUnitCount(team) {
    if (!team || !snap || !snap.bioUnits) return 0;
    var cnt = 0;
    for (var i = 0; i < snap.bioUnits.length; i++) {
        var u = snap.bioUnits[i];
        if (!isEntityValid(u) || u.team !== team) continue;
        if (u.type === refs.larvaUnit || u.type === refs.scavengerUnit) continue;
        cnt++;
    }
    return cnt;
}

function getTeamGlobalBioCap(team, col) {
    // Global bio-unit cap ONLY applies in Campaign defender sectors!
    // Custom Games, Sandbox, Multiplayer & Play-As-Neoplasm (Hive) have NO global cap (-1).
    if (!campaignMod.isCampaignPacingActive()) {
        return -1;
    }
    var h = Math.max(1, col ? (col.hearts | 0) : 1);
    var baseCap = Math.min(34, 12 + h * 5);
    var prof = campaignMod.getSectorProfile();
    var bMult = (prof && typeof prof.budgetScaleMult === "number") ? prof.budgetScaleMult : 0.60;
    var userBud = 1.0;
    try {
        userBud = Math.max(50, Math.min(200, Core.settings.getInt("neoplasm-brood-cap", 100))) / 100.0;
    } catch (eB) {}
    return Math.max(10, Math.round(baseCap * bMult * userBud));
}

function isTeamUnderGlobalBioCap(team, col) {
    if (!campaignMod.isCampaignPacingActive()) return true;
    var cap = getTeamGlobalBioCap(team, col);
    if (cap <= 0) return true;
    return getTeamBioUnitCount(team) < cap;
}

function setTileNet(tile, block, team, rot) {
    if (!tile || !block || !team) return false;
    if (Vars.net && Vars.net.client()) return false;
    var r = (typeof rot === "number") ? (rot & 3) : 0;
    try {
        if (typeof tile.setNet === "function") {
            tile.setNet(block, team, r);
            return true;
        }
    } catch (eNet) {}
    try {
        tile.setBlock(block, team, r);
        return true;
    } catch (eBlk) {
        return false;
    }
}

function removeTileNet(tile) {
    if (!tile) return false;
    if (Vars.net && Vars.net.client()) return false;
    try {
        if (typeof tile.removeNet === "function") {
            tile.removeNet();
            return true;
        }
    } catch (eNet) {}
    try {
        tile.remove();
        return true;
    } catch (eRem) {
        return false;
    }
}

function setJsPreSaveHook(hookRunnable) {
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.setJsPreSaveHook === "function") {
            javaBridge.mgrObj.setJsPreSaveHook(hookRunnable);
            return true;
        }
        if (javaBridge.mSetJsPreSaveHook) {
            invokeStatic(javaBridge.mSetJsPreSaveHook, [hookRunnable]);
            return true;
        }
    } catch (e) {}
    return false;
}

function setJsSaveBlob(blobStr) {
    ensureJavaBridge();
    var s = (blobStr != null) ? String(blobStr) : "";
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.setJsSaveBlob === "function") {
            javaBridge.mgrObj.setJsSaveBlob(s);
            return true;
        }
        if (javaBridge.mSetJsSaveBlob) {
            invokeStatic(javaBridge.mSetJsSaveBlob, [s]);
            return true;
        }
    } catch (e) {}
    return false;
}

function consumePendingJsLoadBlob() {
    ensureJavaBridge();
    try {
        if (javaBridge.mgrObj && typeof javaBridge.mgrObj.consumePendingJsLoadBlob === "function") {
            var res = javaBridge.mgrObj.consumePendingJsLoadBlob();
            return res ? String(res) : "";
        }
        if (javaBridge.mConsumePendingJsLoadBlob) {
            var res2 = invokeStatic(javaBridge.mConsumePendingJsLoadBlob, []);
            return res2 ? String(res2) : "";
        }
    } catch (e) {}
    return "";
}

module.exports = {
    loadClassicClass: loadClassicClass,
    chargeAdrenal: chargeAdrenal,
    cauterizeTile: cauterizeTile,
    isTileCauterized: isTileCauterized,
    isDeathAvoidanceEnabled: isDeathAvoidanceEnabled,
    getThreatGridInfo: getThreatGridInfo,
    getColonyStateObj: getColonyStateObj,
    setJsPreSaveHook: setJsPreSaveHook,
    setJsSaveBlob: setJsSaveBlob,
    consumePendingJsLoadBlob: consumePendingJsLoadBlob,
    getGroundThreat: getGroundThreat,
    getAirThreat: getAirThreat,
    addGroundThreat: addGroundThreat,
    addAirThreat: addAirThreat,
    carveThreatRadius: carveThreatRadius,
    markPathfinderThreatDirty: markPathfinderThreatDirty,
    markPathfinderThreatDirtyNow: markPathfinderThreatDirtyNow,
    setRallyPhase: setRallyPhase,
    setIntelAlert: setIntelAlert,
    setColonySanctuary: setColonySanctuary,
    setColonyBreach: setColonyBreach,
    useColonyAI: useColonyAI,
    getHatchEffect: getHatchEffect,
    getAdrenalEffect: getAdrenalEffect,
    getSplatEffect: getSplatEffect,
    refs: refs,
    ensureRefs: ensureRefs,
    getItemTier: getItemTier,
    isPlayerContainmentBlock: isPlayerContainmentBlock,
    isNeoplasmOrgan: isNeoplasmOrgan,
    isNeoplasmBioUnitName: isNeoplasmBioUnitName,
    isSpawnerBuild: isSpawnerBuild,
    getSpawnerReq: getSpawnerReq,
    getCanonicalTierItem: getCanonicalTierItem,
    countBuildingTier: countBuildingTier,
    consumeBuildingTier: consumeBuildingTier,
    updateSnapshot: updateSnapshot,
    getSnapshot: getSnapshot,
    getTeamBioUnitCount: getTeamBioUnitCount,
    getTeamGlobalBioCap: getTeamGlobalBioCap,
    isTeamUnderGlobalBioCap: isTeamUnderGlobalBioCap,
    registerSpawnedBioUnit: registerSpawnedBioUnit,
    setTileNet: setTileNet,
    removeTileNet: removeTileNet,
    forceRefresh: forceRefresh,
    resetWorld: resetWorld
};
