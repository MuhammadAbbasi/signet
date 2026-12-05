import React, { Suspense, useEffect, useState } from 'react';

const AppV1 = React.lazy(() => import('./AppV1'));
const AppV2 = React.lazy(() => import('./v2/AppV2'));

function isV2Path(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/v2(?:\/|$)/i.test(window.location.pathname);
}

export default function App() {
  const [v2, setV2] = useState<boolean>(isV2Path);

  useEffect(() => {
    const onPopState = () => setV2(isV2Path());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (target: 'v1' | 'v2') => {
    const nextPath = target === 'v2' ? '/v2' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setV2(target === 'v2');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <Suspense
      fallback={
        <div
          className={`min-h-screen flex items-center justify-center text-xs font-medium ${
            v2 ? 'bg-[#060A13] text-[#94A3B8]' : 'bg-[#F8FAFC] text-[#64748B]'
          }`}
        >
          Loading Signet…
        </div>
      }
    >
      {v2 ? (
        <AppV2 onSwitchToV1={() => navigateTo('v1')} />
      ) : (
        <AppV1 onSwitchToV2={() => navigateTo('v2')} />
      )}
    </Suspense>
  );
}
