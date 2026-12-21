// Neoplasm: Living Infection + Apex + Ferro-Swarm - Entry Point (v2.11.1)
// Shared Mega-Colony Graph + Full Unit AI Overhaul & Global Death Avoidance Engine
// + Subterranean Rifts, Brood Weavers, Subterranean Lurkers, T5 Rift Sovereign, Quarantine Nanites & Bio-Static Counterplay
// + Infestation from Within (Trojans & Conduits) + Hive Wave Rally Staging + Chunk v4 Save/Load Persistence & Co-Op Sync
// + Ashveil Moon 8-Sector Erekir Campaign + Rampant Field + Tri-Front Crucible

var colony = require("na-colony");
var spawners = require("na-spawners");
var factories = require("na-factories");
var elemental = require("na-elemental");
var planner = require("na-planner");
var director = require("na-director");
var routing = require("na-routing");
var containment = require("na-containment");
var defenses = require("na-defenses");
var unitsMod = require("na-units");
var tactics = require("na-tactics");
var assimilate = require("na-assimilate");
var droppods = require("na-droppods");
var logistics = require("na-logistics");
var evolution = require("na-evolution");
var creep = require("na-creep");
var biomass = require("na-biomass");
var aiCounter = require("na-ai-counter");
var ui = require("na-ui");
var campaign = require("na-campaign");
var bestiary = require("na-bestiary");
var audioMod = require("na-audio");
var evoHud = require("na-evo-hud");
var metastasis = require("na-metastasis");
var orbital = require("na-orbital");
var unitInfect = require("na-unit-infect");
var larvae = require("na-larvae");
var riftCounter = require("na-rift-counter");
var nanites = require("na-nanites");
var trojan = require("na-trojan");
var rally = require("na-rally");
var ferro = require("na-ferro");

var initialized = false;
var eventsRegistered = false;

function serializeAllJsState() {
    try {
        var evoObj = evolution.exportPersistState();
        var crArr = creep.exportPersistState();
        var orbArr = orbital.exportPersistState();
        var riftObj = (typeof riftCounter.exportPersistState === "function") ? riftCounter.exportPersistState() : null;
        var trojObj = (typeof trojan.exportPersistState === "function") ? trojan.exportPersistState() : null;
        var rallyObj = (typeof rally.exportPersistState === "function") ? rally.exportPersistState() : null;
        var nanArr = (typeof nanites.exportPersistState === "function") ? nanites.exportPersistState() : null;
        var ferroObj = (typeof ferro.exportPersistState === "function") ? ferro.exportPersistState() : null;

        var hasCr = !!(crArr && crArr.length > 0);
        var hasOrb = !!(orbArr && orbArr.length > 0);
        var hasNan = !!(nanArr && nanArr.length > 0);
        if (!evoObj && !hasCr && !hasOrb && !riftObj && !trojObj && !rallyObj && !hasNan && !ferroObj) {
            colony.setJsSaveBlob("");
            return;
        }
        var payload = { v: 2 };
        if (evoObj) payload.evo = evoObj;
        if (hasCr) payload.cr = crArr;
        if (hasOrb) payload.orb = orbArr;
        if (riftObj) payload.rift = riftObj;
        if (trojObj) payload.troj = trojObj;
        if (rallyObj) payload.rally = rallyObj;
        if (hasNan) payload.nan = nanArr;
        if (ferroObj) payload.ferro = ferroObj;
        colony.setJsSaveBlob(JSON.stringify(payload));
    } catch (eSer) {}
}

function tryRestorePendingJsState() {
    try {
        var raw = colony.consumePendingJsLoadBlob();
        if (!raw || raw.length === 0) return false;
        var data = JSON.parse(String(raw));
        if (!data || typeof data !== "object") return false;
        if (data.evo) evolution.importPersistState(data.evo);
        if (data.cr) creep.importPersistState(data.cr);
        if (data.orb) orbital.importPersistState(data.orb);
        if (data.rift && typeof riftCounter.importPersistState === "function") riftCounter.importPersistState(data.rift);
        if (data.troj && typeof trojan.importPersistState === "function") trojan.importPersistState(data.troj);
        if (data.rally && typeof rally.importPersistState === "function") rally.importPersistState(data.rally);
        if (data.nan && typeof nanites.importPersistState === "function") nanites.importPersistState(data.nan);
        if (data.ferro && typeof ferro.importPersistState === "function") ferro.importPersistState(data.ferro);
        return true;
    } catch (eRes) {
        return false;
    }
}

function resetRuntimeModules() {
    colony.resetWorld();
    spawners.resetWorld();
    factories.resetWorld();
    elemental.resetWorld();
    planner.resetWorld();
    director.resetWorld();
    routing.resetWorld();
    containment.resetWorld();
    defenses.resetWorld();
    unitsMod.resetWorld();
    tactics.resetWorld();
    assimilate.resetWorld();
    droppods.resetWorld();
    logistics.resetWorld();
    evolution.resetWorld();
    creep.resetWorld();
    biomass.resetWorld();
    aiCounter.resetWorld();
    audioMod.resetWorld();
    evoHud.resetWorld();
    metastasis.resetWorld();
    orbital.resetWorld();
    unitInfect.resetWorld();
    larvae.resetWorld();
    riftCounter.resetWorld();
    nanites.resetWorld();
    trojan.resetWorld();
    rally.resetWorld();
    ferro.resetWorld();
}

if (!eventsRegistered) {
    eventsRegistered = true;

    Events.on(ClientLoadEvent, function() {
        if (initialized) return;
        initialized = true;
        colony.ensureRefs();
        colony.setJsPreSaveHook(run(serializeAllJsState));
        elemental.ensureElementalRefs();
        spawners.bindApexContent();
        unitsMod.applyUnitTierOverhaul();
        tactics.initTactics();
        containment.initContainment();
        assimilate.initAssimilate();
        droppods.initDropPods();
        factories.initFactories();
        logistics.initLogistics();
        evolution.initEvolution();
        metastasis.initMetastasis();
        orbital.initOrbital();
        unitInfect.initUnitInfect();
        larvae.initLarvae();
        riftCounter.initRiftCounter();
        nanites.initNanites();
        trojan.initTrojans();
        rally.initRally();
        ferro.initFerro();
        creep.initCreep();
        biomass.initBiomass();
        aiCounter.initAiCounter();
        campaign.initCampaign();
        bestiary.initBestiary();
        audioMod.initAudio();
        ui.registerSettings();
        evoHud.initEvoHud();
    });

    Events.on(WorldLoadEvent, function() {
        campaign.onWorldLoad();
        bestiary.onWorldLoad();
        resetRuntimeModules();
        tryRestorePendingJsState();
    });

    try {
        if (typeof EventType !== "undefined" && EventType.SaveLoadEvent) {
            Events.on(EventType.SaveLoadEvent, function() {
                tryRestorePendingJsState();
            });
        }
    } catch (eSlEv) {}

    // Clear all cached Java Building/Unit references & timers when leaving a map or returning to menu
    try {
        if (typeof ResetEvent !== "undefined") {
            Events.on(ResetEvent, function() {
                campaign.resetWorld();
                resetRuntimeModules();
            });
        }
    } catch (eRst) {}

    Events.run(Trigger.update, function() {
        colony.updateSnapshot();
        metastasis.updateMetastasis();
        orbital.updateOrbital();
        campaign.updateCampaign(colony.getSnapshot(), metastasis);
        spawners.updateApexSpawners();
        factories.updateFactories();
        elemental.updateElemental();
        routing.updateRouting();
        planner.updatePlanner();
        director.updateDirector();
        containment.updateContainment();
        defenses.updateDefenses();
        unitsMod.updateBossPhases();
        tactics.updateTactics();
        assimilate.updateAssimilate();
        unitInfect.updateUnitInfect();
        larvae.updateLarvae();
        riftCounter.updateRiftCounter();
        nanites.updateNanites();
        trojan.updateTrojans();
        rally.updateRally();
        ferro.updateFerro();
        droppods.updateDropPods();
        logistics.updateLogistics();
        evolution.updateEvolution();
        creep.updateCreep();
        biomass.updateBiomass();
        aiCounter.updateAiCounter();
        bestiary.updateBestiary();
        evoHud.updateEvoHud();
    });

    Events.run(Trigger.draw, function() {
        creep.drawCreepEffects();
        factories.drawFactoryEffects();
        containment.drawContainmentEffects();
        defenses.drawDefenseEffects();
        tactics.drawTacticsOverlay();
        assimilate.drawAssimilateEffects();
        unitInfect.drawUnitInfectEffects();
        larvae.drawLarvaeEffects();
        riftCounter.drawRiftCounterEffects();
        nanites.drawNaniteEffects();
        trojan.drawTrojanEffects();
        rally.drawRallyEffects();
        ferro.drawFerroEffects();
        droppods.drawDropPods();
        logistics.drawLogisticsEffects();
        evolution.drawEvolutionEffects();
        biomass.drawBiomassEffects();
        aiCounter.drawAiCounterOverlay();
        metastasis.drawMetastasisEffects();
        orbital.drawOrbitalEffects();
    });
}
