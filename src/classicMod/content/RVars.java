package classicMod.content;

import arc.struct.Seq;
import classicMod.library.ai.PathfinderCustom;
import mindustry.Vars;
import mindustry.content.Items;
import mindustry.type.Item;

public class RVars extends Vars {
    public static PathfinderCustom pathfinderCustom;

    /**
     * Raw deposits that Caustic Extractors can mine (both Erekir and Serpulo floor/wall ores,
     * intentionally excluding sand and scrap).
     * IMPORTANT: Populated inside loadOres() / loadContent() AFTER Mindustry creates vanilla Items,
     * because Mod constructors run BEFORE Vars.content.createBaseContent()!
     */
    public static final Seq<Item> CordCanDrill = new Seq<>();

    public static void loadOres() {
        CordCanDrill.clear();
        Item[] erekirOres = new Item[]{
                Items.beryllium,
                Items.graphite,
                Items.tungsten,
        };
        for (Item item : erekirOres) {
            if (item != null) CordCanDrill.add(item);
        }
        if (NeoplasmSettings.mineSerpuloOres) {
            Item[] serpuloOres = new Item[]{
                    Items.copper,
                    Items.lead,
                    Items.coal,
                    Items.titanium,
                    Items.thorium,
            };
            for (Item item : serpuloOres) {
                if (item != null) CordCanDrill.add(item);
            }
        }
    }

    public static boolean canDrill(Item item) {
        if (item == null) return false;
        if (CordCanDrill.isEmpty() && Items.beryllium != null) {
            loadOres();
        }
        return CordCanDrill.contains(item);
    }

    @Override
    public void loadAsync() {
        super.loadAsync();
        init_RVars();
    }

    public static void init_RVars() {
        if (pathfinderCustom == null) {
            pathfinderCustom = new PathfinderCustom();
        }
    }
}
