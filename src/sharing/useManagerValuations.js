import { useEffect, useState } from 'react';
import { sharingApi } from './sharingApi.js';

export default function useManagerValuations(carIds, userId) {
  const key = carIds.map(String).sort().join(',');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!key || !userId) return;
    const ids = key.split(',');
    let active = true;
    let loading = false;
    let permitted = true;

    async function refresh() {
      if (!active || loading || !permitted || document.hidden) return;
      loading = true;
      try {
        const byCar = {};
        for (let offset = 0; offset < ids.length && active; offset += 100) {
          const { submissions } = await sharingApi('list-manager-submissions', { carIds: ids.slice(offset, offset + 100) });
          for (const entry of submissions) {
            if (entry.submission?.submittedAt) (byCar[entry.carId] ||= []).push(entry);
          }
        }
        if (!active) return;
        Object.values(byCar).forEach(entries =>
          entries.sort((a, b) => b.submission.submittedAt.localeCompare(a.submission.submittedAt))
        );
        setResult({ userId, byCar });
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          permitted = false;
          if (active) setResult(null);
        }
      } finally {
        loading = false;
      }
    }

    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [key, userId]);

  return result?.userId === userId ? result?.byCar : undefined;
}
