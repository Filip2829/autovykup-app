import React, { useState, useRef, useEffect } from "react";
import {createPortal} from 'react-dom'
import {supabase} from '../supabase'
import css from './studio.css?inline'
async function upload(file,settings){
 const image=new Image(),src=url(file)
 image.src=src
 try{
 await image.decode()
 const scale=Math.min(1,2048/Math.max(image.naturalWidth,image.naturalHeight))
 const c=document.createElement('canvas')
 c.width=Math.round(image.naturalWidth*scale);c.height=Math.round(image.naturalHeight*scale)
 c.getContext('2d').drawImage(image,0,0,c.width,c.height)
 const body=await new Promise(r=>c.toBlob(r,'image/jpeg',.91))
 if(!body||body.size>4000000)throw Error('Zkus menší snímek.')
 const {data:{session}}=await supabase.auth.getSession()
 if(!session)throw Error('Přihlas se znovu.')
 return await fetch('/api/studio',{method:'POST',body,headers:{'Content-Type':'application/octet-stream','X-Settings':JSON.stringify(settings),Authorization:'Bearer '+session.access_token}})
 }finally{URL.revokeObjectURL(src)}
}
export default function PhotoStudio({onBack}){
 const ref=useRef(null)
 const [root,mount]=useState(null)
 useEffect(()=>{const el=ref.current;mount(el.shadowRoot||el.attachShadow({mode:'open'}))},[])
 return <div ref={ref}>{root&&createPortal(<><style>{css}</style><Studio onBack={onBack}/></>,root)}</div>
}
import { zipSync } from "fflate";
import studioURL from "./showroom.jpg?inline";
import classicURL from "./bg.png?inline";
const backgrounds = [studioURL, classicURL].map((src) => {
  const img = new Image(),
    tile = document.createElement("canvas");
  tile.width = 1600;
  tile.height = 1200;
  img.onload = () => {
    tile.getContext("2d").drawImage(img, 0, 0, 1600, 1200);
    tile.dataset.loaded = "1";
  };
  img.src = src;
  return tile;
});

const url = (b) => URL.createObjectURL(b);
function download(b, name) {
  const a = document.createElement("a");
  a.href = url(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const resultName = (i) =>
  "Opportunity-" + String(i + 1).padStart(2, "0") + ".jpg";
function Studio({onBack}) {
  const [items, setItems] = useState([]),
    [index, select] = useState(0),
    [busy, setBusy] = useState(false),
    [error, report] = useState("");
  const [settings, configure] = useState({
    brand: true,
    glass: true,
    white: false,
    classic: false,
    reflection: 0.31,
    shadow: 1,
  });
  const [tool, choose] = useState(""),
    [original, show] = useState(false),
    [radius, resize] = useState(14);
  const input = useRef(),
    canvas = useRef(),
    stop = useRef(false),
    drawing = useRef(false),
    history = useRef([]);
  const current = items[index],
    count = items.filter((x) => x.blob).length;
  const patch = (id, p) =>
    setItems((list) => list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  useEffect(() => {
    if (history.current.id !== current?.id) {
      history.current = [];
      history.current.id = current?.id;
      choose("");
      show(false);
    }
    const c = canvas.current;
    if (!c || !current?.result) return;
    const img = new Image();
    img.onload = () => c.getContext("2d").drawImage(img, 0, 0, 1600, 1200);
    img.src = current.result;
    return () => {
      img.onload = null;
    };
  }, [current?.id, current?.result]);
  async function process(queue) {
    if (busy) return;
    stop.current = false;
    setBusy(true);
    report("");
    history.current.length = 0;
    choose("");
    show(false);
    for (const item of queue) {
      if (stop.current) {
        patch(item.id, { state: "Pozastaveno" });
        continue;
      }
      patch(item.id, { state: "Zpracovávám…" });
      try {
        const response=await upload(item.file,settings)
        if (!response.ok||!response.headers.get('content-type')?.includes('image/jpeg')) throw Error(response.status===401?'Přihlas se znovu.':'Úprava se nezdařila. Zkus obnovit snímek z originálu.');
        const blob = await response.blob();
        if (item.result) URL.revokeObjectURL(item.result);
        patch(item.id, {
          blob,
          result: url(blob),
          plates: Number(response.headers.get("x-plates")),
          state: "Hotovo",
          approved: false,
          settings: JSON.stringify(settings),
        });
      } catch (e) {
        patch(item.id, { state: "Chyba", approved: false });
        report(e.message);
      }
    }
    setBusy(false);
  }
  function add(files) {
    if (busy) return;
    const list = Array.from(files).filter(
      (f) => /\.(jpe?g|png|webp)$/i.test(f.name) && f.size <= 25 * 1024 ** 2,
    );
    if (list.length !== files.length || items.length + list.length > 40) {
      report("Vyber až 40 fotek JPG, PNG nebo WebP, každou do 25 MB.");
      return;
    }
    if (!list.length) return;
    const next = list.map((file) => ({
      file,
      id: crypto.randomUUID(),
      src: url(file),
      state: "Čeká",
    }));
    select(items.length);
    setItems([...items, ...next]);
    process(next);
  }
  function clear() {
    if (
      !confirm(
        "Odebrat všechny snímky včetně úprav? Originály na disku zůstanou.",
      )
    )
      return;
    for (const i of items) {
      URL.revokeObjectURL(i.src);
      if (i.result) URL.revokeObjectURL(i.result);
    }
    setItems([]);
    select(0);
    report("");
  }
  async function zip() {
    const files = {};
    for (const [i, t] of items.entries())
      if (t.approved && t.blob)
        files[resultName(i)] = new Uint8Array(await t.blob.arrayBuffer());
    download(
      new Blob([zipSync(files, { level: 0 })], { type: "application/zip" }),
      "Opportunity-inzerce.zip",
    );
  }
  function draw(e) {
    if (!tool || busy || original || !current.blob) return;
    const c = canvas.current,
      ctx = c.getContext("2d"),
      rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * 1600) / rect.width,
      y = ((e.clientY - rect.top) * 1200) / rect.height;
    if (e.type === "pointerdown") {
      c.setPointerCapture(e.pointerId);
      drawing.current = true;
      history.current.push(ctx.getImageData(0, 0, 1600, 1200));
      if (history.current.length > 6) history.current.shift();
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
    if (!drawing.current) return;
    ctx.lineWidth = radius * 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const tile = backgrounds[Number(JSON.parse(current.settings).classic)];
    if (tool === "erase" && !tile.dataset.loaded) return;
    ctx.strokeStyle =
      tool === "erase"
        ? ctx.createPattern(tile, "no-repeat")
        : tool === "plate"
          ? "#17191e"
          : "#39444f";
    ctx.lineTo(x + 0.01, y);
    ctx.stroke();
  }
  function save() {
    drawing.current = false;
    canvas.current.toBlob(
      (blob) => {
        URL.revokeObjectURL(current.result);
        patch(current.id, { blob, result: url(blob), approved: false });
      },
      "image/jpeg",
      0.97,
    );
  }
  const approved = items.filter((x) => x.approved).length;
  return (
    <main>
      <header><button disabled={busy} onClick={()=>{if(!items.length||confirm("Opustit fotostudio? Neuložené úpravy se ztratí.")) onBack()}}>← AutoVýkup</button>
        <div>
          <small>AUTOVÝKUP　 /　 OPPORTUNITY</small>
          <h1>Fotostudio</h1>
        </div>
        <button disabled={busy || !approved} className="gold" onClick={zip}>
          Stáhnout ZIP · {approved}
        </button>
      </header>
      <div className="layout">
        <aside>
          <h2>Vzhled série</h2>
          <fieldset disabled={busy}>
            <select
              aria-label="Showroom"
              value={settings.classic ? "classic" : "pro"}
              onChange={(e) =>
                configure({
                  ...settings,
                  classic: e.target.value === "classic",
                })
              }
            >
              <option value="pro">Showroom · Panorama</option>
              <option value="classic">Studio · Classic</option>
            </select>
            {Object.entries({
              brand: "Logo Opportunity na SPZ",
              glass: "Potlačit pozadí za skly",
              white: "Sjednotit bílý lak",
            }).map(([k, label]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={settings[k]}
                  onChange={(e) =>
                    configure({ ...settings, [k]: e.target.checked })
                  }
                />
                {label}
              </label>
            ))}
            {["shadow", "reflection"].map((k) => (
              <label className="slider" key={k}>
                {k === "shadow" ? "Stín" : "Odraz"}
                <input
                  type="range"
                  min={k === "shadow" ? 0.3 : 0}
                  max={k === "shadow" ? 1.3 : 0.55}
                  step=".01"
                  value={settings[k]}
                  onChange={(e) =>
                    configure({ ...settings, [k]: +e.target.value })
                  }
                />
              </label>
            ))}
            <button className="gold" onClick={() => input.current.click()}>
              ＋ Nahrát fotografie
            </button>
            <input
              hidden
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                add(e.target.files);
                e.target.value = "";
              }}
            />
            {items.length > 0 && (
              <>
                <button
                  onClick={() => {
                    if (confirm("Přepsat upravené verze celé série?"))
                      process(items);
                  }}
                >
                  Přepočítat sérii
                </button>
                <button onClick={clear}>Vyprázdnit sérii</button>
              </>
            )}
          </fieldset>
          {busy && (
            <button onClick={() => (stop.current = true)}>
              Zastavit po snímku
            </button>
          )}
          <p>
            Pouze exteriér. Nahráním odešleš zmenšenou fotku na server AutoVýkupu k úpravě. Po zavření stránky se série ztratí.
          </p>
        </aside>
        <section
          onDrop={(e) => {
            e.preventDefault();
            add(e.dataTransfer.files);
          }}
          onDragOver={(e) => e.preventDefault()}
        >
          {error && <p role="alert">{error}</p>}
          {!current ? (
            <button className="drop" onClick={() => input.current.click()}>
              <strong>Vyber nebo přetáhni fotky vozu</strong>
              <span>JPG, PNG nebo WebP · do 25 MB na snímek</span>
              <span>Fotky zpracuje server AutoVýkupu.</span>
            </button>
          ) : (
            <>
              <div className="line">
                <strong>
                  {index + 1} / {items.length} · {current.state}
                </strong>
                <span>
                  Hotovo {count} z {items.length}
                </span>
                {current.blob && (
                  <button onClick={() => show(!original)}>
                    {original ? "Zobrazit úpravu" : "Porovnat originál"}
                  </button>
                )}
              </div>
              <div className="stage">
                {(!current.blob || original) && (
                  <img src={current.src} alt="Originál" />
                )}
                <canvas
                  hidden={!current.blob || original}
                  ref={canvas}
                  width="1600"
                  height="1200"
                  className={tool ? "brush" : ""}
                  onPointerDown={draw}
                  onPointerMove={draw}
                  onPointerUp={() => {
                    if (drawing.current) save();
                  }}
                  onPointerCancel={() => {
                    if (drawing.current) save();
                  }}
                />
              </div>
              {current.blob && (
                <>
                  <p>
                    {current.plates
                      ? "Počet zakrytých SPZ: " + current.plates
                      : "SPZ nenalezena. Pokud je vidět, zakryj ji ručně."}{" "}
                    Ověř také skla, zrcátka a okraje auta.
                  </p>
                  <div className="line">
                    <button
                      disabled={busy || original}
                      onClick={() => choose(tool === "glass" ? "" : "glass")}
                    >
                      {tool === "glass" ? "✓ " : ""}Retuš skla
                    </button>
                    <button
                      disabled={busy || original}
                      onClick={() => choose(tool === "plate" ? "" : "plate")}
                    >
                      {tool === "plate" ? "✓ " : ""}Zakrýt SPZ
                    </button>
                    {tool && (
                      <input
                        aria-label="Šířka štětce"
                        type="range"
                        min="2"
                        max="60"
                        value={radius}
                        onChange={(e) => resize(+e.target.value)}
                      />
                    )}
                    <button
                      disabled={busy || original}
                      onClick={() => choose(tool === "erase" ? "" : "erase")}
                    >
                      {tool === "erase" ? "✓ " : ""}Obnovit pozadí
                    </button>
                    <button
                      disabled={busy || original}
                      onClick={() => {
                        const last = history.current.pop();
                        if (last) {
                          canvas.current
                            .getContext("2d")
                            .putImageData(last, 0, 0);
                          save();
                        }
                      }}
                    >
                      Zpět
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        history.current.length = 0;
                        process([current]);
                      }}
                    >
                      Obnovit z originálu
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => download(current.blob, resultName(index))}
                    >
                      Stáhnout JPG
                    </button>
                    <button
                      disabled={busy}
                      className="gold"
                      onClick={() => {
                        patch(current.id, { approved: !current.approved });
                        if (!current.approved && index + 1 < items.length)
                          select(index + 1);
                      }}
                    >
                      {current.approved ? "✓ Schváleno" : "Schválit do ZIP"}
                    </button>
                  </div>
                </>
              )}
              <div className="rail">
                {items.map((t, i) => (
                  <button
                    key={t.id}
                    title={t.file.name}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    <img src={t.result || t.src} alt={t.file.name} />
                    {i + 1} {t.approved ? "✓" : t.state}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
