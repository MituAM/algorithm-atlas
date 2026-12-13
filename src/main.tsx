import { lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Layout } from './ui/Layout';
import './ui/global.css';

// The planner pulls in MapLibre (~250 KB gzip), so it and the other heavy pages
// are split out and the landing page stays small.
const PlannerPage = lazy(() => import('./pages/planner/PlannerPage'));
const GalleryPage = lazy(() => import('./pages/gallery/GalleryPage'));
const LabPage = lazy(() => import('./pages/lab/LabPage'));

const router = createBrowserRouter(
  [
    {
      element: <Layout />,
      children: [
        { index: true, element: <Home /> },
        { path: 'planner/:module?', element: <PlannerPage /> },
        { path: 'gallery/*', element: <GalleryPage /> },
        { path: 'lab', element: <LabPage /> },
        { path: '*', element: <NotFound /> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
