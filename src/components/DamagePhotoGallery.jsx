import "./DamagePhotoGallery.css";

function isMobileDamagePhoto(url, vehicleId) {
  if (!vehicleId || typeof url !== "string") return false;
  const path = url.split(/[?#]/, 1)[0];
  const match = path.match(/\/storage\/v1\/object\/public\/car-photos\/vehicle-photos\/(\d+)-damage-[0-9a-f-]{36}\.(?:jpe?g|png|webp|heic|heif)$/i);
  return match?.[1] === String(vehicleId);
}

export default function DamagePhotoGallery({ photos, gallery, vehicleId, children }) {
  const galleryUrls = new Set(gallery || []);
  const saved = Array.isArray(photos) ? photos.filter(photo => galleryUrls.has(photo?.url)) : [];
  const describedUrls = new Set(saved.map(photo => photo.url));
  // Older saves from the vehicle record could drop damage photo metadata.
  for (const url of galleryUrls) {
    if (!describedUrls.has(url) && isMobileDamagePhoto(url, vehicleId)) saved.push({ url });
  }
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
