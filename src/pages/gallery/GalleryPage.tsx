import { Link, useParams } from 'react-router';
import { NotFound } from '../NotFound';
import styles from './GalleryPage.module.css';
import { PROBLEMS } from './problems';

export default function GalleryPage() {
  const slug = useParams()['*'];
  if (slug) {
    const problem = PROBLEMS.find((p) => p.slug === slug);
    if (!problem) return <NotFound />;
    return <problem.Component />;
  }
  return <GalleryIndex />;
}

function GalleryIndex() {
  return (
    <div className={styles.page}>
      <h1>Reductions gallery</h1>
      <p className={styles.lead}>
        Problems that do not look like flow problems, solved by building a flow network whose maximum flow or minimum
        cut is the answer. Each page follows the same outline: the problem, the network, an editable example solved
        step by step, the correctness argument, and the cost.
      </p>
      <ul className={styles.grid}>
        {PROBLEMS.map((p, i) => (
          <li key={p.slug}>
            <Link to={`/gallery/${p.slug}`} className={styles.card}>
              <span className={styles.index}>{String(i + 1).padStart(2, '0')}</span>
              <h2>{p.title}</h2>
              <p>{p.summary}</p>
              <span className={styles.via}>via {p.via}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
