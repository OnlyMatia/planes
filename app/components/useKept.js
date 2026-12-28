import { useEffect, useMemo } from 'react';

const holds = new WeakMap();

export function useKept(create, keys) {
  const item = useMemo(create, keys);
  useEffect(() => {
    holds.set(item, (holds.get(item) || 0) + 1);
    return () => {
      holds.set(item, holds.get(item) - 1);
      setTimeout(() => {
        if (holds.get(item) === 0) item.dispose();
      }, 50);
    };
  }, [item]);
  return item;
}
