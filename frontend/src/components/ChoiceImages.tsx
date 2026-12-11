export default function ChoiceImages({
  images,
}: {
  images?: { label: string | null; url: string }[];
}) {
  return images?.map((image, index) => (
    <img
      key={`${image.url}:${index}`}
      src={image.url}
      alt={image.label ?? `選択肢の図${index + 1}`}
      style={{
        display: 'block',
        maxWidth: '100%',
        maxHeight: '240px',
        objectFit: 'contain',
        marginTop: '0.5rem',
      }}
    />
  ));
}
