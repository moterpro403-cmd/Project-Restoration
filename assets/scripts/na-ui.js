// Neoplasm: Living Infection + Apex - Unified Settings Menu (v1.13.2)
// Merges all expansion settings directly into the existing Neoplasm settings tab
// and removes the obsolete Biological Strain slider so there is only ONE settings menu.

var config = require("na-config");

var mergedDone = false;

function safeIcon(names) {
    if (typeof Icon === "undefined") return null;
    for (var i = 0; i < names.length; i++) {
        try {
            var ic = Icon[names[i]];
            if (ic) return ic;
        } catch (e) {}
    }
    return null;
}

function getFieldReflect(obj, fieldName) {
    if (!obj || !fieldName) return null;
    try {
        var cls = obj.getClass();
        var depth = 0;
        while (cls && depth < 6) {
            try {
                var f = cls.getDeclaredField(fieldName);
                f.setAccessible(true);
                return f.get(obj);
            } catch (eNotHere) {
                cls = cls.getSuperclass();
                depth++;
            }
        }
    } catch (e) {}
    return null;
}

function getSettingsCategories(dialog) {
    if (!dialog) return null;
    try {
        if (typeof dialog.getCategories === "function") {
            var cats = dialog.getCategories();
            if (cats) return cats;
        }
    } catch (e1) {}
    return getFieldReflect(dialog, "categories");
}

function getCategoryTable(cat) {
    if (!cat) return null;
    try {
        if (cat.table) return cat.table;
    } catch (e1) {}
    return getFieldReflect(cat, "table");
}

function getSettingsList(table) {
    if (!table) return null;
    try {
        if (typeof table.getSettings === "function") {
            var s = table.getSettings();
            if (s) return s;
        }
    } catch (e1) {}
    return getFieldReflect(table, "list");
}

function findExistingNeoplasmCategory(dialog) {
    var cats = getSettingsCategories(dialog);
    if (!cats || typeof cats.size !== "number") return null;

    var bundleName = "";
    try {
        if (typeof Core !== "undefined" && Core.bundle && Core.bundle.get) {
            bundleName = String(Core.bundle.get("setting.neoplasm.category", "Neoplasm: Living Infection")).toLowerCase();
        }
    } catch (eB) {}

    for (var i = 0; i < cats.size; i++) {
        var cat = cats.get(i);
        if (!cat) continue;
        var cname = "";
        try {
            if (cat.name) cname = String(cat.name);
            else {
                var rName = getFieldReflect(cat, "name");
                if (rName) cname = String(rName);
            }
        } catch (eN) {}
        var low = cname.toLowerCase();
        if (low.indexOf("neoplasm") >= 0 || (bundleName.length > 0 && low === bundleName)) {
            return cat;
        }
    }
    return null;
}

function pruneObsoleteAndCheckExisting(table) {
    var list = getSettingsList(table);
    if (!list || typeof list.size !== "number") return false;

    var alreadyHasApex = false;
    var removedAny = false;

    for (var i = list.size - 1; i >= 0; i--) {
        var entry = list.get(i);
        if (!entry) continue;
        var ename = "";
        try {
            if (entry.name) ename = String(entry.name);
        } catch (eN) {}

        if (ename === "neoplasm-strain" || ename === config.KEYS.ALERTS || ename === config.KEYS.HEATMAP) {
            try {
                list.remove(i);
                removedAny = true;
            } catch (eRm) {}
        } else if (ename === config.KEYS.ENABLED) {
            alreadyHasApex = true;
        }
    }

    if (removedAny && typeof table.rebuild === "function") {
        try { table.rebuild(); } catch (eRb) {}
    }
    return alreadyHasApex;
}

function makeIntervalProcessor() {
    var fn = function(val) {
        return val + "s";
    };
    try {
        if (typeof SettingsMenuDialog !== "undefined" && SettingsMenuDialog.StringProcessor) {
            return new SettingsMenuDialog.StringProcessor({ get: fn });
        }
    } catch (eSp1) {}
    try {
        return new Packages.mindustry.ui.dialogs.SettingsMenuDialog.StringProcessor({ get: fn });
    } catch (eSp2) {}
    return fn;
}

function appendApexSettings(t) {
    t.checkPref(config.KEYS.EVOLUTION, config.DEFAULTS.EVOLUTION);
    t.checkPref(config.KEYS.CREEP, config.DEFAULTS.CREEP);
    t.checkPref(config.KEYS.BIOMASS, config.DEFAULTS.BIOMASS);
    t.checkPref(config.KEYS.AI_COUNTER, config.DEFAULTS.AI_COUNTER);
    t.checkPref(config.KEYS.METASTASIS, config.DEFAULTS.METASTASIS);
    t.checkPref(config.KEYS.ENABLED, config.DEFAULTS.ENABLED);
    t.checkPref(config.KEYS.BOSSES, config.DEFAULTS.BOSSES);
    t.checkPref(config.KEYS.WATER_FUEL, config.DEFAULTS.WATER_FUEL);
    t.checkPref(config.KEYS.SMART_CORDS, config.DEFAULTS.SMART_CORDS);
    t.checkPref(config.KEYS.SMART_FACTORIES, config.DEFAULTS.SMART_FACTORIES);
    t.checkPref(config.KEYS.SMART_DEFENSES, config.DEFAULTS.SMART_DEFENSES);
    t.checkPref(config.KEYS.CONTAINMENT, config.DEFAULTS.CONTAINMENT);
    t.checkPref(config.KEYS.ASSIMILATE, config.DEFAULTS.ASSIMILATE);
    t.checkPref(config.KEYS.TROJAN, config.DEFAULTS.TROJAN);
    t.checkPref(config.KEYS.RIFTS, config.DEFAULTS.RIFTS);
    t.checkPref(config.KEYS.NANITES, config.DEFAULTS.NANITES);
    t.checkPref(config.KEYS.RALLY, config.DEFAULTS.RALLY);
    t.checkPref(config.KEYS.FERRO_SWARM, config.DEFAULTS.FERRO_SWARM);
    t.checkPref(config.KEYS.DROP_PODS, config.DEFAULTS.DROP_PODS);
    t.checkPref(config.KEYS.LOGISTICS, config.DEFAULTS.LOGISTICS);
    t.sliderPref(config.KEYS.INTERVAL, config.DEFAULTS.INTERVAL, 30, 180, 10, makeIntervalProcessor());
}

function mergeIntoUnifiedSettings() {
    if (mergedDone) return;
    if (!Vars.ui || !Vars.ui.settings) return;
    mergedDone = true;

    try {
        var existingCat = findExistingNeoplasmCategory(Vars.ui.settings);
        if (existingCat) {
            var existingTable = getCategoryTable(existingCat);
            if (existingTable) {
                var alreadyPresent = pruneObsoleteAndCheckExisting(existingTable);
                if (!alreadyPresent) {
                    appendApexSettings(existingTable);
                }
                if (typeof existingTable.rebuild === "function") {
                    try { existingTable.rebuild(); } catch (eRb2) {}
                }
                Log.info("[NeoplasmApex] Merged expansion settings into unified Neoplasm settings category.");
                return;
            }
        }

        // Fallback ONLY if the base Java category was not present
        var catIcon = safeIcon(["units", "defense", "planet", "play"]);
        if (Vars.ui.settings.addCategory) {
            try {
                Vars.ui.settings.addCategory("Neoplasm: Living Infection + Apex", "restored-mind-neoplasm-cardius", cons(appendApexSettings));
            } catch (eStrCat) {
                Vars.ui.settings.addCategory("Neoplasm: Living Infection + Apex", catIcon, cons(appendApexSettings));
            }
        } else if (Vars.ui.settings.game) {
            appendApexSettings(Vars.ui.settings.game);
        }
    } catch (e) {
        Log.err("[NeoplasmApex] Unified settings merge error: " + e);
    }
}

function registerSettings() {
    if (!Vars.ui || !Vars.ui.settings) return;
    // Defer 1 frame so Java NeoplasmSettings.registerUI() finishes creating its category first!
    try {
        if (typeof Core !== "undefined" && Core.app && typeof Core.app.post === "function" && typeof run === "function") {
            Core.app.post(run(function() {
                mergeIntoUnifiedSettings();
            }));
            return;
        }
    } catch (ePost) {}
    mergeIntoUnifiedSettings();
}

module.exports = {
    registerSettings: registerSettings
};
