import { useEffect, useMemo, useState } from 'react'
import { cityArt, DAY, NIGHT } from './city-art'

const isNight = () => document.documentElement.dataset.mode === 'dark'

/** The city as a drawing. It says nothing the page doesn't also say in words. */
export default function CityArt({ id, shape }: { id: string; shape: 'tall' | 'wide' }) {
  const [night, setNight] = useState(isNight)
  useEffect(() => {
    const watch = new MutationObserver(() => setNight(isNight()))
    watch.observe(document.documentElement, { attributeFilter: ['data-mode'] })
    return () => watch.disconnect()
  }, [])
  const svg = useMemo(() => cityArt(id, night ? NIGHT : DAY, shape), [id, night, shape])
  return <div className="city-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}
