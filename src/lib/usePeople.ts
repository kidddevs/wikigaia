import { useEffect } from "react";
import { useStore } from "../store";
import { LAYERS } from "../data/categories";
import type { PeopleData } from "../types";

export function usePeopleData() {
  const setDataset = useStore((s) => s.setDataset);
  const setStatus = useStore((s) => s.setStatus);

  useEffect(() => {
    let cancelled = false;
    for (const layer of LAYERS) {
      fetch(import.meta.env.BASE_URL + layer.dataFile)
        .then((r) => {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json() as Promise<PeopleData>;
        })
        .then((d) => {
          if (!cancelled) setDataset(layer.id, d.people);
        })
        .catch(() => {
          if (!cancelled && layer.id === "people") setStatus("error");
        });
    }
    return () => {
      cancelled = true;
    };
  }, [setDataset, setStatus]);
}
