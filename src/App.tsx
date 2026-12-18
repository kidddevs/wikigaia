import { useEffect, useRef } from "react";
import { useLayerData } from "./lib/useLayerData";
import { useStore } from "./store";
import { LAYER_BY_ID } from "./data/categories";
import { buildHash, parseHash, type LinkState } from "./lib/deepLink";
import GlobeScene from "./components/GlobeScene";
import Search from "./components/Search";
import LayerTabs from "./components/LayerTabs";
import Controls from "./components/Controls";
import CategoryLegend from "./components/CategoryLegend";
import Timeline from "./components/Timeline";
import Hud from "./components/Hud";
import PersonCard from "./components/PersonCard";
import CountryPanel from "./components/CountryPanel";
import Intro from "./components/Intro";
import IdentityCard from "./components/IdentityCard";
import ComparePanel from "./components/ComparePanel";

export default function App() {
  useLayerData();
  const status = useStore((s) => s.status);
  const layerId = useStore((s) => s.layerId);
  const datasets = useStore((s) => s.datasets);
  const layerError = useStore((s) => s.layerError);
  const retryLayer = useStore((s) => s.retryLayer);
  const layer = LAYER_BY_ID[layerId];
  const layerReady = Boolean(datasets[layerId]);
  const introOpen = useStore((s) => s.introOpen);
  const selectedPerson = useStore((s) => s.selectedPerson);
  const selectedCountry = useStore((s) => s.selectedCountry);
  const closePanels = useStore((s) => s.closePanels);
  const modal = useStore((s) => s.modal);
  const closeModal = useStore((s) => s.closeModal);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (useStore.getState().modal) closeModal();
      else closePanels();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeModal, closePanels]);

  // deep links: apply the URL once its layer data is available...
  const pendingLink = useRef<LinkState | null>(parseHash(window.location.hash));
  useEffect(() => {
    const link = pendingLink.current;
    if (!link || status !== "ready") return;
    const s = useStore.getState();
    if (link.layer && link.layer !== s.layerId && LAYER_BY_ID[link.layer]) {
      s.openLayer(link.layer);
      return;
    }
    if (!s.datasets[s.layerId]) return;
    s.dismissIntro();
    if (link.country) s.selectCountry(link.country);
    else if (link.person) {
      const person = s.people.find((p) => p.id === link.person);
      if (person) s.selectPerson(person);
    }
    pendingLink.current = null;
  }, [status, layerId, datasets]);

  // ...and keep it in sync with what is on screen
  useEffect(() => {
    if (status !== "ready") return;
    history.replaceState(
      null,
      "",
      buildHash({ layer: layerId, person: selectedPerson?.id, country: selectedCountry ?? undefined }),
    );
  }, [status, layerId, selectedPerson, selectedCountry]);

  return (
    <div className="app">
      <GlobeScene />

      <header className="masthead">
        <div className="brand">WikiGaia</div>
        <div className="tagline">Atlas of Notable Humans</div>
        <LayerTabs />
        <Search />
      </header>

      <Controls />

      {status === "ready" && layerReady && (
        <>
          <CategoryLegend />
          {!layer.live && <Timeline />}
          <Hud />
        </>
      )}

      {status === "ready" && !layerReady && !layerError && (
        <div className="layer-loading">Gathering {layer.label.toLowerCase()} data…</div>
      )}

      {status === "ready" && !layerReady && layerError && (
        <div className="layer-loading">
          {layer.label} could not be loaded.{" "}
          <button className="layer-retry" onClick={retryLayer}>
            Retry
          </button>
        </div>
      )}

      {selectedCountry && <CountryPanel />}
      {selectedPerson && <PersonCard />}
      {modal?.type === "identity" && <IdentityCard country={modal.country} />}
      {modal?.type === "compare" && <ComparePanel country={modal.country} />}

      {status === "loading" && (
        <div className="boot">
          <div className="boot-title">WikiGaia</div>
          <div className="boot-line">Gathering the atlas…</div>
        </div>
      )}
      {status === "error" && (
        <div className="boot">
          <div className="boot-title">WikiGaia</div>
          <div className="boot-line">
            The atlas could not be loaded. Run <code>npm run data</code> to build it.
          </div>
        </div>
      )}

      {introOpen && status === "ready" && <Intro />}
    </div>
  );
}
