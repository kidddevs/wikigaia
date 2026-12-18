import { useEffect, useRef } from "react";
import { useStore } from "../store";
import { LAYER_BY_ID } from "../data/categories";
import { loadLayerData } from "./layerData";

/**
 * Loads the current layer's dataset on demand and keeps it in the store.
 * Static layers come from public/data; the Live layer streams from USGS.
 */
export function useLayerData() {
  const layerId = useStore((s) => s.layerId);
  const setMigration = useStore((s) => s.setMigration);
  const datasets = useStore((s) => s.datasets);
  const setDataset = useStore((s) => s.setDataset);
  const setStatus = useStore((s) => s.setStatus);
  const inFlight = useRef(new Set<string>());

  // optional enrichment: where people died (for connection arcs)
  useEffect(() => {
    fetch(import.meta.env.BASE_URL + "data/migration.json")
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => setMigration(m))
      .catch(() => setMigration({}));
  }, [setMigration]);

  useEffect(() => {
    if (datasets[layerId] || inFlight.current.has(layerId)) return;
    const layer = LAYER_BY_ID[layerId];
    inFlight.current.add(layerId);
    loadLayerData(layer)
      .then((people) => setDataset(layerId, people))
      .catch((err) => {
        console.warn("layer failed to load", layerId, err);
        if (layerId === "people") setStatus("error");
      })
      .finally(() => inFlight.current.delete(layerId));
  }, [layerId, datasets, setDataset, setStatus]);
}
