import { useStore } from "../store";

export default function Controls() {
  const surprise = useStore((s) => s.surprise);
  const requestReset = useStore((s) => s.requestReset);
  const openIntro = useStore((s) => s.openIntro);
  const migration = useStore((s) => s.migration);
  const showMigration = useStore((s) => s.showMigration);
  const toggleMigration = useStore((s) => s.toggleMigration);
  const hasMigration = Object.keys(migration).length > 0;
  return (
    <div className="controls">
      {hasMigration && (
        <button
          className="control-btn"
          data-active={showMigration}
          aria-pressed={showMigration}
          onClick={toggleMigration}
        >
          Migration
        </button>
      )}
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
