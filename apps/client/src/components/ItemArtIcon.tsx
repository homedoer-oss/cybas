import { ReactNode, useEffect, useState } from "react";

interface ItemArtIconProps {
  itemId: string;
  alt: string;
  className?: string;
  fallback: ReactNode;
}

/**
 * Renders an equipment item's generated .webp art from `/assets/items/<itemId>.webp`,
 * gracefully falling back to an emoji or color swatch if the asset is not present yet.
 */
export function ItemArtIcon({ itemId, alt, className, fallback }: ItemArtIconProps) {
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setMissing(false);
  }, [itemId]);

  if (missing) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={`/assets/items/${itemId}.webp`}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => setMissing(true)}
    />
  );
}
