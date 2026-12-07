import { useState } from 'react';

/**
 * <img> for hot-linked photography (Earth satellite hero, forest canopy…).
 * If the image cannot be loaded (offline, blocked network, CDN outage) it
 * degrades to a dark geospatial gradient instead of showing a broken-image
 * icon and alt text over an empty panel.
 */
export function RemoteImage({ className = '', alt = '', ...rest }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${className} bg-[radial-gradient(ellipse_at_30%_20%,#16365a_0%,#0b1a2e_45%,#080d16_100%)]`}
      />
    );
  }

  return <img alt={alt} className={className} onError={() => setFailed(true)} {...rest} />;
}
