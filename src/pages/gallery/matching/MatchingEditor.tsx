import styles from '../gridEditor.module.css';

export interface MatchingInstance {
  people: number;
  tasks: number;
  /** Set of "person-task" keys. */
  can: ReadonlySet<string>;
}

export const PEOPLE = ['Ana', 'Bogdan', 'Carmen', 'Dan', 'Elena', 'Florin', 'Gabriela', 'Horia'];
export const TASKS = ['API', 'UX', 'DB', 'QA', 'Ops', 'App', 'Docs', 'Sec'];
export const MAX_SIDE = 8;

export const key = (person: number, task: number) => `${person}-${task}`;

interface Props {
  value: MatchingInstance;
  onChange: (next: MatchingInstance) => void;
  /** Matched task of each person, for marking cells. */
  matchedTask: ReadonlyMap<number, number>;
}

/** Who-can-do-what grid: rows are people, columns are tasks. */
export function MatchingEditor({ value, onChange, matchedTask }: Props) {
  const toggle = (p: number, t: number) => {
    const can = new Set(value.can);
    const k = key(p, t);
    if (can.has(k)) can.delete(k);
    else can.add(k);
    onChange({ ...value, can });
  };

  const removePerson = (p: number) =>
    onChange({ people: value.people - 1, tasks: value.tasks, can: shift(value.can, (a, b) => (a === p ? null : [a > p ? a - 1 : a, b])) });
  const removeTask = (t: number) =>
    onChange({ people: value.people, tasks: value.tasks - 1, can: shift(value.can, (a, b) => (b === t ? null : [a, b > t ? b - 1 : b])) });

  return (
    <div className={styles.editor}>
      <table className={styles.grid}>
        <caption className="visually-hidden">Which person can do which task</caption>
        <thead>
          <tr>
            <th />
            {Array.from({ length: value.tasks }, (_, t) => (
              <th key={t} scope="col">
                <span>{TASKS[t]}</span>
                {value.tasks > 1 && (
                  <button type="button" className={styles.remove} onClick={() => removeTask(t)} aria-label={`Remove task ${TASKS[t]}`}>
                    ×
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: value.people }, (_, p) => (
            <tr key={p}>
              <th scope="row">
                {value.people > 1 && (
                  <button type="button" className={styles.remove} onClick={() => removePerson(p)} aria-label={`Remove ${PEOPLE[p]}`}>
                    ×
                  </button>
                )}
                {PEOPLE[p]}
              </th>
              {Array.from({ length: value.tasks }, (_, t) => {
                const on = value.can.has(key(p, t));
                const matched = matchedTask.get(p) === t;
                return (
                  <td key={t}>
                    <label className={`${styles.cell} ${on ? styles.on : ''} ${matched ? styles.matched : ''}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(p, t)}
                        aria-label={`${PEOPLE[p]} can do ${TASKS[t]}`}
                      />
                    </label>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.actions}>
        <button
          type="button"
          disabled={value.people >= MAX_SIDE}
          onClick={() => onChange({ ...value, people: value.people + 1 })}
        >
          + person
        </button>
        <button
          type="button"
          disabled={value.tasks >= MAX_SIDE}
          onClick={() => onChange({ ...value, tasks: value.tasks + 1 })}
        >
          + task
        </button>
      </div>
    </div>
  );
}

function shift(
  can: ReadonlySet<string>,
  map: (person: number, task: number) => [number, number] | null,
): Set<string> {
  const out = new Set<string>();
  for (const k of can) {
    const [a, b] = k.split('-').map(Number) as [number, number];
    const next = map(a, b);
    if (next) out.add(key(...next));
  }
  return out;
}
