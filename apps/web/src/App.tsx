import { DocumentDetail } from './components/DocumentDetail';
import { DocumentList } from './components/DocumentList';
import { useHashRoute } from './hooks';

export function App() {
  const route = useHashRoute();
  return (
    <>
      <header className="topbar"><a href="#/">Extraction Review</a></header>
      {route.documentId
        ? <DocumentDetail key={`${route.documentId}:${route.version ?? 'current'}`} documentId={route.documentId} version={route.version} />
        : <DocumentList />}
    </>
  );
}
