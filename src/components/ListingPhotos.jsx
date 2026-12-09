import { useEffect, useState } from "react";
import { supabase } from "../supabase.js";

const pageSize = 100;
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function validatePhoto(file) {
  if (!Object.hasOwn(extensions, file.type)) {
    throw new Error("Použijte JPG, PNG nebo WebP. HEIC nejprve převeďte do JPG.");
  }
  if (!file.size || file.size > 12 * 1024 * 1024) {
    throw new Error("Fotografie může mít nejvýše 12 MB.");
  }
}

function photoBucket() {
  return supabase.storage.from("vehicle-documents");
}

async function loadPhotos(folder) {
  const bucket = photoBucket();
  const names = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await bucket.list(folder, {
      limit: pageSize, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw error;
    const page = data || [];
    names.push(...page.filter((file) => file.id && /\.(?:jpg|png|webp)$/iu.test(file.name)).map((file) => file.name));
    if (page.length < pageSize) break;
  }
  if (!names.length) return [];
  const photos = names.map((name) => ({ name, path: `${folder}/${name}` }));
  const { data, error } = await bucket.createSignedUrls(photos.map((photo) => photo.path), 3600);
  if (error) throw error;
  const urls = new Map((data || []).map(({ path, signedUrl }) => [path, signedUrl]));
  return photos.map((photo) => ({ ...photo, url: urls.get(photo.path) }));
}

export default function ListingPhotos({ carId }) {
  const folder = `${carId}/advertising-photos`;
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    loadPhotos(folder)
      .then((items) => { if (active) setPhotos(items); })
      .catch(() => { if (active) setError("Fotografie pro inzerci se nepodařilo načíst."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [folder, refresh]);

  async function upload(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length || working) return;
    setError("");
    try { files.forEach(validatePhoto); }
    catch (failure) { setError(failure.message); return; }
    setWorking(true);
    try {
      const batch = Date.now();
      const bucket = photoBucket();
      let failed = 0;
      for (const [index, file] of files.entries()) {
        const name = `${batch}-${String(index + 1).padStart(3, "0")}-${crypto.randomUUID()}.${extensions[file.type]}`;
        const { error: uploadError } = await bucket.upload(`${folder}/${name}`, file, { upsert: false, contentType: file.type });
        if (uploadError) failed += 1;
      }
      setPhotos(await loadPhotos(folder));
      if (failed) setError(`Nepodařilo se nahrát ${failed} z ${files.length} fotografií.`);
    } catch { setError("Nahrání nebo načtení galerie se nepodařilo dokončit."); }
    finally { setWorking(false); }
  }

  async function download(photo, index) {
    setError("");
    try {
      const extension = photo.name.split(".").pop();
      const { data, error: signingError } = await photoBucket().createSignedUrl(photo.path, 60, {
        download: `vuz-${carId}-inzerce-${String(index + 1).padStart(2, "0")}.${extension}`,
      });
      if (signingError || !data?.signedUrl) throw new Error();
      const link = document.createElement("a");
      link.href = data.signedUrl;
      link.click();
    } catch { setError("Fotografii se nepodařilo stáhnout."); }
  }

  async function remove(photo) {
    if (working || !window.confirm("Smazat tuto fotografii z galerie pro inzerci?")) return;
    setWorking(true);
    setError("");
    try {
      const { error: removeError } = await photoBucket().remove([photo.path]);
      if (removeError) throw removeError;
      setPhotos((items) => items.filter((item) => item.path !== photo.path));
    } catch { setError("Fotografii se nepodařilo smazat."); }
    finally { setWorking(false); }
  }

  return (
    <section className="card decision listingPhotos">
      <h2>Hotové fotografie pro inzerci{photos.length > 0 && ` (${photos.length})`}</h2>
      <label className="uploadBox">Nahrát hotové fotografie
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={loading || working} onChange={upload} />
      </label>
      {error && <p className="badText" role="alert">{error}</p>}
      {error && <button type="button" className="primary outline" disabled={loading || working}
        onClick={() => { setError(""); setLoading(true); setRefresh((value) => value + 1); }}>Obnovit galerii</button>}
      {loading || working ? <p role="status">{loading ? "Načítám fotografie…" : "Zpracovávám fotografie…"}</p> : null}
      {!loading && !error && !photos.length && <p>Galerie je zatím prázdná.</p>}
      <div className="photoGrid">
        {photos.map((photo, index) => (
          <div className="photoItem" key={photo.path}>
            {photo.url && <a href={photo.url} target="_blank" rel="noreferrer">
              <img src={photo.url} alt={`Fotografie pro inzerci ${index + 1}`} loading="lazy" />
            </a>}
            <div className="photoActions">
              <button type="button" className="primary outline" onClick={() => download(photo, index)}>Stáhnout</button>
              <button type="button" className="danger outlineDanger" disabled={working} onClick={() => remove(photo)}>Smazat</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
