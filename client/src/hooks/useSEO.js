import { useEffect } from 'react';

/**
 * Custom hook to dynamically update document title and SEO meta tags.
 * 
 * @param {Object} param0 
 * @param {string} param0.title - The title of the page
 * @param {string} param0.description - The description of the page
 * @param {boolean} param0.exact - If true, uses exact title. Otherwise, appends ' | CodeArena'
 */
export function useSEO({ title, description, exact = false }) {
  const defaultTitle = 'CodeArena | Real-time Coding Battles & Practice';
  const finalTitle = title ? (exact ? title : `${title} | CodeArena`) : defaultTitle;

  // Effects don't run while prerendering, so hand the tags to scripts/prerender.mjs here.
  // eslint-disable-next-line react-hooks/immutability -- build-time only, removed from the browser bundle
  if (import.meta.env.SSR) globalThis.__pageSEO = { title: finalTitle, description };

  useEffect(() => {
    document.title = finalTitle;
    
    // Update generic meta tags
    const _updateMeta = (name, content, attr = 'name') => {
      let el = document.querySelector(`meta[${attr}="${name}"]`);
      if (el) {
        el.setAttribute('content', content);
      } else {
        el = document.createElement('meta');
        el.setAttribute(attr, name);
        el.setAttribute('content', content);
        document.head.appendChild(el);
      }
    };

    _updateMeta('title', finalTitle);
    _updateMeta('og:title', finalTitle, 'property');
    _updateMeta('twitter:title', finalTitle, 'property');

    if (description) {
      _updateMeta('description', description);
      _updateMeta('og:description', description, 'property');
      _updateMeta('twitter:description', description, 'property');
    }

    // One address per page, without the query string, the trailing slash or Render's own domain.
    const url = `https://codearena.sbs${window.location.pathname.replace(/\/+$/, '') || '/'}`;
    _updateMeta('og:url', url, 'property');
    _updateMeta('twitter:url', url, 'property');
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', url);

    return () => {
      // Optional: don't necessarily reset on unmount to prevent flickering during fast navigation
    };
  }, [finalTitle, description]);
}
