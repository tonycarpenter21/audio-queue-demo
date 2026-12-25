import { Routes, Route, Navigate } from 'react-router-dom';
import { type JSX, lazy, MutableRefObject, Suspense } from 'react';
import { AudioQueueVisualizerHandle } from '../AudioQueueVisualizer/AudioQueueVisualizer';
import ExampleTab from '../ExampleTab';
import { Example, ExampleTabs, ExampleTabRoutes, FadeOption } from '../types';

/**
 * Device diagnostics are only in builds for testing on a phone (npm run phone sets
 * VITE_DEVICE_QA). The comparison is written out here so the bundler drops the page from the
 * public build entirely.
 */
const DiagnosticsPage = import.meta.env.VITE_DEVICE_QA === 'true' ? lazy(() => import('../Diagnostics/DiagnosticsPage')) : undefined;

interface AppRoutesProps {
  examples: Record<string, Example[]>;
  onFadeOptionChange: (option: FadeOption) => void;
  visualizerRefs: MutableRefObject<AudioQueueVisualizerHandle | null>[];
}

function AppRoutes({ examples, onFadeOptionChange, visualizerRefs }: AppRoutesProps): JSX.Element {
  const createExampleTabRoute = (tab: ExampleTabs): JSX.Element => (
    <ExampleTab currentExampleTab={tab} examples={examples} onFadeOptionChange={onFadeOptionChange} visualizerRefs={visualizerRefs} />
  );

  // Get all tabs that should have routes (exclude dropdown container)
  const routableTabs: ExampleTabs[] = Object.values(ExampleTabs).filter((tab: ExampleTabs) => tab !== ExampleTabs.OTHER_FEATURES);

  return (
    <Routes>
      <Route element={<Navigate replace to={ExampleTabRoutes[ExampleTabs.QUEUE_MANAGEMENT]} />} path="/" />
      {DiagnosticsPage && (
        <Route
          element={
            <Suspense fallback={null}>
              <DiagnosticsPage />
            </Suspense>
          }
          path="/diagnostics"
        />
      )}
      {routableTabs.map((tab: ExampleTabs) => (
        <Route element={createExampleTabRoute(tab)} key={tab} path={ExampleTabRoutes[tab]} />
      ))}
      {/* Any other address (a mistyped link, /diagnostics on the public site) shows the first tab */}
      <Route element={<Navigate replace to={ExampleTabRoutes[ExampleTabs.QUEUE_MANAGEMENT]} />} path="*" />
    </Routes>
  );
}

export default AppRoutes;
