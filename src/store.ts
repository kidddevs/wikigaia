import { create } from "zustand";
import type { Person } from "./types";
import { CATEGORIES, primaryCategory, type LayerId } from "./data/categories";

const allActive = () =>
  Object.fromEntries(CATEGORIES.map((c) => [c.id, true])) as Record<string, boolean>;

const maxYearOf = (people: Person[]) => people.reduce((m, p) => Math.max(m, p.year), 0);

export type Status = "loading" | "ready" | "error";

export type ModalState =
  | { type: "identity"; country: string }
  | { type: "compare"; country: string }
  | null;

interface AppState {
  people: Person[];
  datasets: Partial<Record<LayerId, Person[]>>;
  layerId: LayerId;
  status: Status;
  active: Record<string, boolean>;
  year: number;
  playing: boolean;
  selectedPerson: Person | null;
  selectedCountry: string | null;
  introOpen: boolean;
  resetSignal: number;
  modal: ModalState;
  setDataset: (id: LayerId, people: Person[]) => void;
  openLayer: (id: LayerId) => void;
  layerError: string | null;
  reloadKey: number;
  migration: Record<string, { lat: number; lon: number; country: string }>;
  showMigration: boolean;
  setMigration: (m: Record<string, { lat: number; lon: number; country: string }>) => void;
  toggleMigration: () => Promise<void>;
  setLayerError: (message: string | null) => void;
  retryLayer: () => void;
  setStatus: (status: Status) => void;
  toggleCategory: (id: string) => void;
  setYear: (year: number) => void;
  setPlaying: (playing: boolean) => void;
  selectPerson: (person: Person | null) => void;
  selectCountry: (country: string | null) => void;
  closePanels: () => void;
  dismissIntro: () => void;
  openIntro: () => void;
  requestReset: () => void;
  surprise: () => void;
  openIdentity: (country: string) => void;
  openCompare: (country: string) => void;
  closeModal: () => void;
}

export const useStore = create<AppState>((set, get) => ({
  people: [],
  datasets: {},
  layerId: "people",
  status: "loading",
  active: allActive(),
  year: 2026,
  playing: false,
  selectedPerson: null,
  selectedCountry: null,
  introOpen: true,
  resetSignal: 0,
  modal: null,

  setDataset: (id, people) => {
    const datasets = { ...get().datasets, [id]: people };
    if (get().layerId !== id) {
      set({ datasets });
      return;
    }
    set({ datasets, people, status: "ready", year: maxYearOf(people) });
  },

  openLayer: (id) => {
    if (id === get().layerId) return;
    const people = get().datasets[id] ?? [];
    set({
      layerId: id,
      people,
      year: people.length ? maxYearOf(people) : 2026,
      active: allActive(),
      selectedPerson: null,
      selectedCountry: null,
      playing: false,
      modal: null,
      layerError: null,
    });
  },
  layerError: null,
  reloadKey: 0,
  migration: {},
  showMigration: false,
  setMigration: (migration) => set({ migration }),
  toggleMigration: async () => {
    if (get().showMigration) {
      set({ showMigration: false });
      return;
    }
    if (!Object.keys(get().migration).length) {
      try {
        const res = await fetch(import.meta.env.BASE_URL + "data/migration.json");
        set({ migration: res.ok ? await res.json() : {} });
      } catch {
        set({ migration: {} });
      }
    }
    set({ showMigration: true });
  },
  setLayerError: (message) => set({ layerError: message }),
  retryLayer: () => set({ reloadKey: get().reloadKey + 1, layerError: null }),

  setStatus: (status) => set({ status }),

  toggleCategory: (id) => {
    const active = get().active;
    const next = { ...active, [id]: !active[id] };
    if (!Object.values(next).some(Boolean)) return; // never hide everything
    set({ active: next });
  },

  setYear: (year) => set({ year }),
  setPlaying: (playing) => set({ playing }),

  selectPerson: (person) =>
    set({ selectedPerson: person, selectedCountry: null, playing: false }),
  selectCountry: (country) =>
    set({ selectedCountry: country, selectedPerson: null, playing: false }),
  closePanels: () => set({ selectedPerson: null, selectedCountry: null }),
  dismissIntro: () => set({ introOpen: false }),
  openIntro: () => set({ introOpen: true }),
  requestReset: () => set({ resetSignal: get().resetSignal + 1 }),

  surprise: () => {
    const { people, active, year } = get();
    const pool = people.filter((p) => active[primaryCategory(p)] && p.year <= year);
    const source = pool.length ? pool : people;
    if (!source.length) return;
    const pick = source[Math.floor(Math.random() * source.length)];
    set({ selectedPerson: pick, selectedCountry: null, playing: false });
  },

  openIdentity: (country) => set({ modal: { type: "identity", country } }),
  openCompare: (country) => set({ modal: { type: "compare", country } }),
  closeModal: () => set({ modal: null }),
}));
