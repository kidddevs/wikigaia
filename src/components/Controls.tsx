import { useStore } from "../store";

export default function Controls() {
  const surprise = useStore((s) => s.surprise);
  const requestReset = useStore((s) => s.requestReset);
  const openIntro = useStore((s) => s.openIntro);
  return (
    <div className="controls">
      <button className="control-btn" onClick={surprise}>
        Surprise me
      </button>
      <button className="control-btn" onClick={requestReset}>
        Reset view
      </button>
      <button className="control-btn" onClick={openIntro}>
        About
      </button>
    </div>
  );
}
