import type { AtlasCity } from './types'

/**
 * Builds an accessible HTML marker for MapLibre / Mapbox:
 *
 *   const el = createMarkerElement(city, () => selectCity(city.id))
 *   new maplibregl.Marker({ element: el }).setLngLat([city.lng!, city.lat!]).addTo(map)
 *
 * If your map is custom SVG instead, skip this file and just put
 * data-gta-marker={city.state} on each marker element. The CSS does the rest.
 */
export function createMarkerElement(city: AtlasCity, onSelect: () => void): HTMLElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'gta-marker'
  el.dataset.gtaMarker = city.state
  el.setAttribute('aria-label', `${city.city}, ${city.country}: ${city.state.replace('-', ' ')}`)
  el.style.cssText = 'background:none;border:0;padding:6px;'
  el.innerHTML = '<span class="gta-marker__dot"></span>'
  el.addEventListener('click', onSelect)
  return el
}
