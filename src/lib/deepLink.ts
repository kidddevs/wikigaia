import { LAYER_BY_ID, type LayerId } from "../data/categories";

export interface LinkState {
  layer?: LayerId;
  person?: string;
  country?: string;
}

/** Parses #layer=music&country=Kenya (or #person=Q42) from the URL hash. */
export function parseHash(hash: string): LinkState | null {
  if (!hash || hash.length < 2) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const state: LinkState = {};
  const layer = params.get("layer") as LayerId | null;
  if (layer && LAYER_BY_ID[layer]) state.layer = layer;
  const person = params.get("person");
  const country = params.get("country");
  if (person) state.person = person;
  else if (country) state.country = country;
  return Object.keys(state).length ? state : null;
}

export function buildHash(state: LinkState): string {
  const params = new URLSearchParams();
  if (state.layer) params.set("layer", state.layer);
  if (state.person) params.set("person", state.person);
  else if (state.country) params.set("country", state.country);
  return "#" + params.toString();
}
