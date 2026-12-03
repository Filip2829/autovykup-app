import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import AppModal from "../components/ui/AppModal.jsx";
import ManagerValuationResult from "./ManagerValuationResult.jsx";
import { sharingApi } from "./sharingApi.js";
import "./sharing.css";

const notifyPermission = () => typeof Notification === "undefined" ? "unsupported" : Notification.permission;
const noticeKey = entry => `${entry.id}:${entry.submission.submittedAt}`;
const displayName = entry => entry.vehicleName || entry.requestNumber || "Vůz";
const sentTime = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Prague" });

function readNoticeState(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(stored?.known) && Array.isArray(stored?.read)) return stored;
  } catch {
    // The inbox still works when browser storage is unavailable.
  }
  return null;
}

function saveNoticeState(key, state) {
  try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Use in-memory state. */ }
}

export default function ManagerValuationNotifications({ userId, onOpenSource }) {
  const storageKey = `autovykup:manager-inbox:${userId}`;
  const latest = useRef(null);
  const [inbox, setInbox] = useState([]);
  const [read, setRead] = useState(() => readNoticeState(storageKey)?.read ?? []);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState("");
  const [permission, setPermission] = useState(notifyPermission);

  useEffect(() => {
    let active = true;
    let loading = false;
    let permitted = true;

    async function refresh() {
      if (!active || loading || !permitted || (document.hidden && notifyPermission() !== "granted")) return;
      loading = true;
      try {
        const { submissions } = await sharingApi("list-manager-inbox");
        if (!active) return;
        const entries = Array.isArray(submissions) ? submissions : [];
        const previous = readNoticeState(storageKey) ?? latest.current;
        const known = new Set(previous?.known);
        const received = previous ? entries.filter(entry => !known.has(noticeKey(entry))) : [];
        const snapshot = {
          known: [...new Set([...entries.map(noticeKey), ...known])].slice(0, 300),
          read: previous?.read ?? [],
        };
        latest.current = snapshot;
        if (!previous || received.length) saveNoticeState(storageKey, snapshot);
        setInbox(entries);

        if (received.length) {
          setNotice(received.length === 1
            ? `Nové nacenění od manažera · ${displayName(received[0])}`
            : `Nová nacenění od manažera (${received.length})`);
          if (notifyPermission() === "granted") {
            try {
              const notification = new Notification("AutoVýkup", {
                body: "Manažer poslal nacenění. Otevřete upozornění v aplikaci.",
                tag: "autovykup-manager-valuation",
              });
              notification.onclick = () => {
                window.focus();
                setOpen(true);
                notification.close();
              };
            } catch {
              // Some mobile browsers support the in-app inbox only.
            }
          }
        }
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          permitted = false;
          if (active) setInbox([]);
        }
      } finally {
        loading = false;
      }
    }

    function syncRead(event) {
      if (event.key === storageKey) setRead(readNoticeState(storageKey)?.read ?? []);
    }

    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", syncRead);
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", syncRead);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
    };
  }, [storageKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 12000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const readKeys = new Set(read);
  const unread = inbox.filter(entry => !readKeys.has(noticeKey(entry))).length;

  function markRead(entries) {
    const previous = readNoticeState(storageKey) ?? latest.current;
    const next = {
      known: previous?.known ?? [],
      read: [...new Set([...entries.map(noticeKey), ...(previous?.read ?? [])])].slice(0, 300),
    };
    latest.current = next;
    saveNoticeState(storageKey, next);
    setRead(next.read);
  }

  function openInbox() {
    setNotice("");
    setSelected(null);
    setOpen(true);
  }

  async function enableBrowserNotifications() {
    try { setPermission(await Notification.requestPermission()); }
    catch { setPermission("unsupported"); }
  }

  return <>
    <button className="primary outline managerInboxBell" type="button" onClick={openInbox}
      aria-haspopup="dialog" aria-label={unread ? `Nacenění od manažera, nepřečtené: ${unread}` : "Upozornění na nacenění od manažera"}>
      <Bell size={18} aria-hidden="true" />
      {unread > 0 && <span className="matchCountBadge" aria-hidden="true">{unread}</span>}
    </button>
    {!open && notice && <div className="managerInboxToast appNotification" role="status">
      <span>{notice}</span>
      <div>
        <button type="button" className="primary outline" onClick={openInbox}>Zobrazit</button>
        <button type="button" className="notificationClose" onClick={() => setNotice("")} aria-label="Zavřít upozornění">×</button>
      </div>
    </div>}
    {open && <AppModal isOpen title={selected ? displayName(selected) : "Nacenění od manažera"} onClose={() => setOpen(false)}>
      {selected ? <div className="vehicleShareEditor">
        <ManagerValuationResult submission={selected.submission} />
        <div className="shareActions">
          <button type="button" className="back" onClick={() => setSelected(null)}>Zpět na upozornění</button>
          <button type="button" className="primary" onClick={() => { setOpen(false); onOpenSource(selected); }}>
            {selected.carId ? "Otevřít kartu vozu" : "Otevřít poptávku"}
          </button>
        </div>
      </div> : <div className="vehicleShareEditor">
        <div className="shareActions">
          {permission === "default" && <button type="button" className="primary outline" onClick={enableBrowserNotifications}>Zapnout upozornění prohlížeče</button>}
          {permission === "granted" && <small>Upozornění prohlížeče jsou zapnutá, dokud je aplikace otevřená.</small>}
          {permission === "denied" && <small>Upozornění prohlížeče jsou v nastavení webu zablokovaná.</small>}
          {unread > 0 && <button type="button" className="back" onClick={() => markRead(inbox)}>Označit vše jako přečtené</button>}
        </div>
        {inbox.length ? <ul className="managerInboxList">
          {inbox.map(entry => <li key={noticeKey(entry)}>
            <button type="button" className="managerInboxRow" onClick={() => { markRead([entry]); setSelected(entry); }}>
              <span><strong>{displayName(entry)}</strong>
                <small>{sentTime.format(new Date(entry.submission.submittedAt))}{entry.requestNumber && ` · ${entry.requestNumber}`}</small>
              </span>
              {!readKeys.has(noticeKey(entry)) && <span className="matchCountBadge">Nové</span>}
            </button>
          </li>)}
        </ul> : <p>Zatím tu nejsou odeslaná nacenění.</p>}
      </div>}
    </AppModal>}
  </>;
}
