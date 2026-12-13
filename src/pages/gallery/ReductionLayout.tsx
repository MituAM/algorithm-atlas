import type { ReactNode } from 'react';
import { Link } from 'react-router';
import styles from './ReductionLayout.module.css';

export interface ReductionSections {
  title: string;
  /** One sentence under the title. */
  tagline: ReactNode;
  problem: ReactNode;
  model: ReactNode;
  solve: ReactNode;
  correctness: ReactNode;
  complexity: ReactNode;
}

const SECTIONS = [
  ['problem', 'Problem'],
  ['model', 'Model as a flow network'],
  ['solve', 'Solve it'],
  ['correctness', 'Why it is correct'],
  ['complexity', 'Complexity'],
] as const;

/** Every gallery page has the same five numbered sections. */
export function ReductionLayout(props: ReductionSections) {
  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <Link to="/gallery" className={styles.back}>
          ← Reductions
        </Link>
        <h1>{props.title}</h1>
        <p className={styles.tagline}>{props.tagline}</p>
        <nav className={styles.toc} aria-label="Sections">
          {SECTIONS.map(([id, label], i) => (
            <a key={id} href={`#${id}`}>
              <span>{i + 1}</span>
              {label}
            </a>
          ))}
        </nav>
      </header>

      {SECTIONS.map(([id, label], i) => (
        <section key={id} id={id} className={id === 'solve' ? `${styles.section} ${styles.wide}` : styles.section}>
          <h2>
            <span className={styles.number}>{i + 1}</span>
            {label}
          </h2>
          <div className={styles.body}>{props[id]}</div>
        </section>
      ))}
    </article>
  );
}
