import { Link } from 'react-router';

export function NotFound() {
  return (
    <div style={{ padding: '48px 20px', maxWidth: 640, margin: '0 auto' }}>
      <h1>Page not found</h1>
      <p>
        That address does not match any page. <Link to="/">Back to the start</Link>.
      </p>
    </div>
  );
}
