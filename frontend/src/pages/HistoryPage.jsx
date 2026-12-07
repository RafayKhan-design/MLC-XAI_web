import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';
import { PredictionHistorySection } from '../components/history/PredictionHistorySection';

export function HistoryPage() {
  return (
    <PageTransition>
      <PageIntro
        eyebrow="Workspace / History"
        title="Prediction History"
        description="Browse, filter, inspect, or remove your saved satellite classification records."
      />
      <PredictionHistorySection limit={30} searchable />
    </PageTransition>
  );
}
