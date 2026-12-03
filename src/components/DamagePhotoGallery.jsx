import "./DamagePhotoGallery.css";

export default function DamagePhotoGallery({ photos, gallery, children }) {
  const galleryUrls = new Set(gallery || []);
  const saved = Array.isArray(photos) ? photos.filter(photo => galleryUrls.has(photo?.url)) : [];
  if (!saved.length && !children?.length) return null;

  return (
    <div className="damagePhotoGallery" aria-label="Fotografie poškození">
      {saved.map(({ id, url, description }, index) => (
        <figure className="damagePhoto" key={id || url}>
          <a href={url} target="_blank" rel="noreferrer">
            <img src={url} alt={description || `Fotografie poškození ${index + 1}`} loading="lazy" />
          </a>
          {description && <figcaption>{description}</figcaption>}
        </figure>
      ))}
      {children}
    </div>
  );
}
