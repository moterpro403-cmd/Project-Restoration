// Neoplasm: Living Infection + Apex - Configuration (v1.6.0)
// Strictly ES5, zero RegExp, Java Integer boxing for Core.settings

var KEYS = {
    ENABLED: "neoplasm-apex-enabled",
    BOSSES: "neoplasm-apex-bosses",
    CONTAINMENT: "neoplasm-apex-containment",
    WATER_FUEL: "neoplasm-apex-water-fuel",
    SMART_CORDS: "neoplasm-apex-smart-cords",
    SMART_FACTORIES: "neoplasm-apex-smart-factories",
    SMART_DEFENSES: "neoplasm-apex-smart-defenses",
    ALERTS: "neoplasm-apex-alerts",
    HEATMAP: "neoplasm-apex-heatmap",
    ASSIMILATE: "neoplasm-apex-assimilate",
    DROP_PODS: "neoplasm-apex-droppods",
    LOGISTICS: "neoplasm-apex-logistics",
    EVOLUTION: "neoplasm-apex-evolution",
    CREEP: "neoplasm-apex-creep",
    BIOMASS: "neoplasm-apex-biomass",
    AI_COUNTER: "neoplasm-apex-ai-counter",
    METASTASIS: "neoplasm-apex-metastasis",
    TROJAN: "neoplasm-apex-trojan",
    RIFTS: "neoplasm-apex-rifts",
    NANITES: "neoplasm-apex-nanites",
    RALLY: "neoplasm-apex-rally",
    FERRO_SWARM: "neoplasm-apex-ferro-swarm",
    INTERVAL: "neoplasm-apex-interval"
};

var DEFAULTS = {
    ENABLED: true,
    BOSSES: true,
    CONTAINMENT: true,
    WATER_FUEL: true,
    SMART_CORDS: true,
    SMART_FACTORIES: true,
    SMART_DEFENSES: true,
    ALERTS: false,
    HEATMAP: false,
    ASSIMILATE: true,
    DROP_PODS: true,
    LOGISTICS: true,
    EVOLUTION: true,
    CREEP: true,
    BIOMASS: true,
    AI_COUNTER: true,
    METASTASIS: true,
    TROJAN: true,
    RIFTS: true,
    NANITES: true,
    RALLY: true,
    FERRO_SWARM: true,
    INTERVAL: 65
};

function isEnabled() { return true; }
function bossesEnabled() { return true; }
function containmentEnabled() { return true; }
function waterFuelEnabled() { return true; }
function smartCordsEnabled() { return true; }
function smartFactoriesEnabled() { return true; }
function smartDefensesEnabled() { return true; }
function alertsEnabled() { return false; }
function heatmapEnabled() { return false; }
function assimilateEnabled() { return true; }
function dropPodsEnabled() { return true; }
function logisticsEnabled() { return true; }
function evolutionEnabled() { return true; }
function creepEnabled() { return true; }
function biomassEnabled() { return true; }
function aiCounterEnabled() { return true; }
function metastasisEnabled() { return true; }
function trojanEnabled() { return true; }
function riftsEnabled() { return true; }
function nanitesEnabled() { return true; }
function rallyEnabled() { return true; }
function ferroSwarmEnabled() { return true; }
function getGrowthIntervalSec() { return DEFAULTS.INTERVAL; }

module.exports = {
    KEYS: KEYS,
    DEFAULTS: DEFAULTS,
    isEnabled: isEnabled,
    bossesEnabled: bossesEnabled,
    containmentEnabled: containmentEnabled,
    waterFuelEnabled: waterFuelEnabled,
    smartCordsEnabled: smartCordsEnabled,
    smartFactoriesEnabled: smartFactoriesEnabled,
    smartDefensesEnabled: smartDefensesEnabled,
    alertsEnabled: alertsEnabled,
    heatmapEnabled: heatmapEnabled,
    assimilateEnabled: assimilateEnabled,
    dropPodsEnabled: dropPodsEnabled,
    logisticsEnabled: logisticsEnabled,
    evolutionEnabled: evolutionEnabled,
    creepEnabled: creepEnabled,
    biomassEnabled: biomassEnabled,
    aiCounterEnabled: aiCounterEnabled,
    metastasisEnabled: metastasisEnabled,
    trojanEnabled: trojanEnabled,
    riftsEnabled: riftsEnabled,
    nanitesEnabled: nanitesEnabled,
    rallyEnabled: rallyEnabled,
    ferroSwarmEnabled: ferroSwarmEnabled,
    getGrowthIntervalSec: getGrowthIntervalSec
};
