import { create } from "zustand";
import type { CategoryId, Person } from "./types";
import { CATEGORIES, primaryCategory } from "./data/categories";

const allActive = () =>
  Object.fromEntries(CATEGORIES.map((c) => [c.id, true])) as Record<CategoryId, boolean>;

export type Status = "loading" | "ready" | "error";

interface AppState {
  people: Person[];
  status: Status;
  active: Record<CategoryId, boolean>;
  year: number;
  playing: boolean;
  selectedPerson: Person | null;
  selectedCountry: string | null;
  introOpen: boolean;
  resetSignal: number;
  setPeople: (people: Person[]) => void;
  setStatus: (status: Status) => void;
  toggleCategory: (id: CategoryId) => void;
  setYear: (year: number) => void;
  setPlaying: (playing: boolean) => void;
  selectPerson: (person: Person | null) => void;
  selectCountry: (country: string | null) => void;
  closePanels: () => void;
  dismissIntro: () => void;
  openIntro: () => void;
  requestReset: () => void;
  surprise: () => void;
}

export const useStore = create<AppState>((set, get) => ({
  people: [],
  status: "loading",
  active: allActive(),
  year: 2026,
  playing: false,
  selectedPerson: null,
  selectedCountry: null,
  introOpen: true,
  resetSignal: 0,

  setPeople: (people) => {
    const maxYear = people.reduce((m, p) => Math.max(m, p.year), 0);
    set({ people, status: "ready", year: maxYear });
  },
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
}));
