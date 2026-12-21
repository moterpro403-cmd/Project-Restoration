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
    ALERTS: true,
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

function clampInt(val, min, max, fallback) {
    var n = Math.floor(Number(val));
    if (isNaN(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
}

function isEnabled() {
    return Core.settings.getBool(KEYS.ENABLED, DEFAULTS.ENABLED);
}

function bossesEnabled() {
    return Core.settings.getBool(KEYS.BOSSES, DEFAULTS.BOSSES);
}

function containmentEnabled() {
    return Core.settings.getBool(KEYS.CONTAINMENT, DEFAULTS.CONTAINMENT);
}

function waterFuelEnabled() {
    return Core.settings.getBool(KEYS.WATER_FUEL, DEFAULTS.WATER_FUEL);
}

function smartCordsEnabled() {
    return Core.settings.getBool(KEYS.SMART_CORDS, DEFAULTS.SMART_CORDS);
}

function smartFactoriesEnabled() {
    return Core.settings.getBool(KEYS.SMART_FACTORIES, DEFAULTS.SMART_FACTORIES);
}

function smartDefensesEnabled() {
    return Core.settings.getBool(KEYS.SMART_DEFENSES, DEFAULTS.SMART_DEFENSES);
}

function alertsEnabled() {
    return Core.settings.getBool("neoplasm-colony-alerts", Core.settings.getBool(KEYS.ALERTS, DEFAULTS.ALERTS));
}

function heatmapEnabled() {
    return Core.settings.getBool("neoplasm-tactical-overlay", Core.settings.getBool(KEYS.HEATMAP, DEFAULTS.HEATMAP));
}

function assimilateEnabled() {
    return Core.settings.getBool(KEYS.ASSIMILATE, DEFAULTS.ASSIMILATE);
}

function dropPodsEnabled() {
    return Core.settings.getBool(KEYS.DROP_PODS, DEFAULTS.DROP_PODS);
}

function logisticsEnabled() {
    return Core.settings.getBool(KEYS.LOGISTICS, DEFAULTS.LOGISTICS);
}

function evolutionEnabled() {
    return Core.settings.getBool(KEYS.EVOLUTION, DEFAULTS.EVOLUTION);
}

function creepEnabled() {
    return Core.settings.getBool(KEYS.CREEP, DEFAULTS.CREEP);
}

function biomassEnabled() {
    return Core.settings.getBool(KEYS.BIOMASS, DEFAULTS.BIOMASS);
}

function aiCounterEnabled() {
    return Core.settings.getBool(KEYS.AI_COUNTER, DEFAULTS.AI_COUNTER);
}

function metastasisEnabled() {
    return Core.settings.getBool(KEYS.METASTASIS, DEFAULTS.METASTASIS);
}

function trojanEnabled() {
    return Core.settings.getBool(KEYS.TROJAN, DEFAULTS.TROJAN);
}

function riftsEnabled() {
    return Core.settings.getBool(KEYS.RIFTS, DEFAULTS.RIFTS);
}

function nanitesEnabled() {
    return Core.settings.getBool(KEYS.NANITES, DEFAULTS.NANITES);
}

function rallyEnabled() {
    return Core.settings.getBool(KEYS.RALLY, DEFAULTS.RALLY);
}

function ferroSwarmEnabled() {
    return Core.settings.getBool(KEYS.FERRO_SWARM, DEFAULTS.FERRO_SWARM);
}

function getGrowthIntervalSec() {
    return clampInt(Core.settings.getInt(KEYS.INTERVAL, DEFAULTS.INTERVAL), 30, 180, DEFAULTS.INTERVAL);
}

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
