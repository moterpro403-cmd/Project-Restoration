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
     */
    public static Seq<Item> CordCanDrill = new Seq<>(
            new Item[]{
                    // Erekir ores
                    Items.beryllium,
                    Items.graphite,
                    Items.tungsten,
                    // Serpulo ores
                    Items.copper,
                    Items.lead,
                    Items.coal,
                    Items.titanium,
                    Items.thorium,
            }
    );

    @Override
    public void loadAsync() {
        super.loadAsync();
        init_RVars();
    }

    public static void init_RVars() {
        pathfinderCustom = new PathfinderCustom();
    }
}
