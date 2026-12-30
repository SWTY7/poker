import { lazy, Suspense, useSyncExternalStore, type ReactNode } from 'react'

const CityArt = lazy(() => import('./CityArt'))

const WIDE = '(min-width: 960px) and (min-height: 560px)'

/** Is there room for a picture beside the words? */
export function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE)
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  )
}

export function CityPicture({ id, shape }: { id: string; shape: 'tall' | 'wide' }) {
  return (
    <div className={`city city-${shape}`}>
      <Suspense>
        <CityArt key={id} id={id} shape={shape} />
      </Suspense>
    </div>
  )
}

/** Words on the left, the city on the right; without room for both, just the words. */
export function Split({ city, children }: { city?: string; children: ReactNode }) {
  const wide = useWide()
  if (!wide || !city) return children
  return (
    <div className="split">
      {children}
      <CityPicture id={city} shape="tall" />
    </div>
  )
}
