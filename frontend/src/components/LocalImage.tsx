import { useState } from 'react';

export default function LocalImage({
  filename,
  alt,
  className,
}: {
  filename: string;
  alt: string;
  className: string;
}) {
  const [missing, setMissing] = useState(false);
  return missing ? (
    alt ? (
      <span className={className}>{alt}</span>
    ) : null
  ) : (
    <img
      src={`/private-assets/${encodeURIComponent(filename)}`}
      alt={alt}
      className={className}
      onError={() => setMissing(true)}
    />
  );
}
