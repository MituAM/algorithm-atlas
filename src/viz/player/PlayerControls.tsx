import type { Player } from './usePlayer';
import styles from './PlayerControls.module.css';

const RATES = [0.25, 0.5, 1, 2, 4];

interface Props {
  player: Player;
  /** Name of one step, e.g. "node settled". */
  unit: string;
}

export function PlayerControls({ player, unit }: Props) {
  const current = Math.floor(player.step);
  return (
    <div className={styles.controls}>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.icon}
          onClick={() => player.stepBy(-1)}
          disabled={current <= 0}
          aria-label="Step back"
          title="Step back"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3v10M13 3 6 8l7 5z" /></svg>
        </button>
        <button
          type="button"
          className={`${styles.icon} ${styles.primary}`}
          onClick={player.toggle}
          aria-label={player.playing ? 'Pause' : 'Play'}
          title={player.playing ? 'Pause' : 'Play'}
        >
          {player.playing ? (
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M11 3v10" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l8 5-8 5z" /></svg>
          )}
        </button>
        <button
          type="button"
          className={styles.icon}
          onClick={() => player.stepBy(1)}
          disabled={current >= player.total}
          aria-label="Step forward"
          title="Step forward"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 3v10M3 3l7 5-7 5z" /></svg>
        </button>
        <label className={styles.rate}>
          <span className="visually-hidden">Speed</span>
          <select value={player.rate} onChange={(e) => player.setRate(Number(e.target.value))}>
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <input
        className={styles.scrubber}
        type="range"
        min={0}
        max={player.total}
        value={current}
        onChange={(e) => player.seek(Number(e.target.value))}
        aria-label="Animation position"
      />
      <div className={styles.counter}>
        {current.toLocaleString('en')} / {player.total.toLocaleString('en')} {unit}
      </div>
    </div>
  );
}
