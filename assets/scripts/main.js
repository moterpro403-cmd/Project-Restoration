// Neoplasm: Living Infection + Apex - Entry Point (v2.4.4)
// Shared Mega-Colony Graph + 4 New Factory Organs + Water-Buff/Cryo-Freeze Elemental Rework
// + Animated Apex Units + True Evolutionary Adaptability + Live Evolution HUD + Save/Load Persistence + Co-Op Visual Sync
// + Ashveil Moon 8-Sector Erekir Campaign + Server-Authoritative Orbital Sterilizer + Metastasis Survival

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

var initialized = false;
var eventsRegistered = false;

function serializeAllJsState() {
    try {
        var evoObj = evolution.exportPersistState();
        var crArr = creep.exportPersistState();
        var orbArr = orbital.exportPersistState();
        var hasCr = !!(crArr && crArr.length > 0);
        var hasOrb = !!(orbArr && orbArr.length > 0);
        if (!evoObj && !hasCr && !hasOrb) {
            colony.setJsSaveBlob("");
            return;
        }
        var payload = { v: 1 };
        if (evoObj) payload.evo = evoObj;
        if (hasCr) payload.cr = crArr;
        if (hasOrb) payload.orb = orbArr;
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
        assimilate.initAssimilate();
        droppods.initDropPods();
        factories.initFactories();
        logistics.initLogistics();
        evolution.initEvolution();
        metastasis.initMetastasis();
        orbital.initOrbital();
        unitInfect.initUnitInfect();
        larvae.initLarvae();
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
        droppods.drawDropPods();
        logistics.drawLogisticsEffects();
        evolution.drawEvolutionEffects();
        biomass.drawBiomassEffects();
        aiCounter.drawAiCounterOverlay();
        metastasis.drawMetastasisEffects();
        orbital.drawOrbitalEffects();
    });
}
