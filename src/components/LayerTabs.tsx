import { useStore } from "../store";
import { LAYERS } from "../data/categories";

export default function LayerTabs() {
  const layerId = useStore((s) => s.layerId);
  const openLayer = useStore((s) => s.openLayer);

  return (
    <div className="layers" role="tablist" aria-label="Atlas layers">
      {LAYERS.map((layer) => (
        <button
          key={layer.id}
          role="tab"
          aria-selected={layerId === layer.id}
          data-active={layerId === layer.id}
          onClick={() => openLayer(layer.id)}
        >
          {layer.label}
        </button>
      ))}
    </div>
  );
}
