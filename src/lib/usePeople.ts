import { useEffect } from "react";
import { useStore } from "../store";
import type { PeopleData } from "../types";

export function usePeopleData() {
  const setPeople = useStore((s) => s.setPeople);
  const setStatus = useStore((s) => s.setStatus);
  useEffect(() => {
    let cancelled = false;
    fetch(import.meta.env.BASE_URL + "data/people.json")
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json() as Promise<PeopleData>;
      })
      .then((d) => {
        if (!cancelled) setPeople(d.people);
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [setPeople, setStatus]);
}
