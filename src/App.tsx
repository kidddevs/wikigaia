import { useEffect } from "react";
import { usePeopleData } from "./lib/usePeople";
import { useStore } from "./store";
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
  usePeopleData();
  const status = useStore((s) => s.status);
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

      {status === "ready" && (
        <>
          <CategoryLegend />
          <Timeline />
          <Hud />
        </>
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
