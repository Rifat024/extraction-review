import { DocumentDetail } from './components/DocumentDetail';
import { DocumentList } from './components/DocumentList';
import { Landing } from './components/Landing';
import { QUEUE_HREF } from './constants';
import { useHashRoute } from './hooks';

export function App() {
  const route = useHashRoute();
  return (
    <>
      <header className="topbar">
        <a href="#/" className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Extraction Review
        </a>
        <nav className="topbar-nav">
          <a href={QUEUE_HREF} aria-current={route.page !== 'landing' ? 'page' : undefined}>Review queue</a>
        </nav>
      </header>
      {route.page === 'document' && route.documentId
        ? <DocumentDetail key={`${route.documentId}:${route.version ?? 'current'}`} documentId={route.documentId} version={route.version} />
        : route.page === 'queue' ? <DocumentList /> : <Landing />}
    </>
  );
}
