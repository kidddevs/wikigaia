import { useStore } from "../store";
import { LAYERS } from "../data/categories";

export default function LayerTabs() {
  const layerId = useStore((s) => s.layerId);
  const datasets = useStore((s) => s.datasets);
  const setLayer = useStore((s) => s.setLayer);

  return (
    <div className="layers" role="tablist" aria-label="Atlas layers">
      {LAYERS.map((layer) => (
        <button
          key={layer.id}
          role="tab"
          aria-selected={layerId === layer.id}
          data-active={layerId === layer.id}
          disabled={!datasets[layer.id]}
          onClick={() => setLayer(layer.id)}
        >
          {layer.label}
        </button>
      ))}
    </div>
  );
}
