import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import AppModal from "../components/ui/AppModal.jsx";
import { listSubmittedValuationRequests } from "../onlineValuation/api.js";
import ManagerValuationResult from "./ManagerValuationResult.jsx";
import { sharingApi } from "./sharingApi.js";
import "./sharing.css";

const notifyPermission = () => typeof Notification === "undefined" ? "unsupported" : Notification.permission;
const isCustomerRequest = entry => entry.kind === "customer";
const submittedAt = entry => isCustomerRequest(entry) ? entry.submittedAt : entry.submission.submittedAt;
const noticeKey = entry => isCustomerRequest(entry) ? `customer:${entry.id}` : `${entry.id}:${submittedAt(entry)}`;
const displayName = entry => entry.vehicleName || entry.requestNumber || "Vůz";
const noticeLabel = entry => isCustomerRequest(entry) ? "Poptávka od zákazníka" : "Nacenění od manažera";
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
    let managerPermitted = true;
    let managerEntries = [];
    let customerEntries = [];

    async function refresh() {
      if (!active || loading || (document.hidden && notifyPermission() !== "granted")) return;
      loading = true;
      try {
        const [manager, customer] = await Promise.allSettled([
          managerPermitted ? sharingApi("list-manager-inbox") : undefined,
          listSubmittedValuationRequests(),
        ]);
        if (!active) return;
        const managerLoaded = manager.status === "fulfilled" && Boolean(manager.value);
        const customerLoaded = customer.status === "fulfilled";
        if (managerLoaded) managerEntries = manager.value.submissions ?? [];
        if (manager.status === "rejected" && [401, 403].includes(manager.reason?.status)) {
          managerPermitted = false;
          managerEntries = [];
        }
        if (customerLoaded) {
          customerEntries = customer.value.map(row => ({
            kind: "customer",
            id: row.id,
            requestId: row.id,
            requestNumber: row.number,
            submittedAt: row.submitted_at,
            vehicleName: [row.brand, row.model].filter(Boolean).join(" "),
          }));
        }
        const entries = [...managerEntries, ...customerEntries]
          .sort((left, right) => Date.parse(submittedAt(right)) - Date.parse(submittedAt(left)));
        const previous = readNoticeState(storageKey) ?? latest.current;
        const known = new Set(previous?.known);
        const managerInitialized = previous?.managerInitialized ?? Boolean(previous);
        const customerInitialized = previous?.customerInitialized ?? false;
        const received = entries.filter(entry => !known.has(noticeKey(entry)) && (
          isCustomerRequest(entry) ? customerLoaded && customerInitialized : managerLoaded && managerInitialized
        ));
        const previousRead = previous?.read ?? [];
        const firstCustomerLoad = customerLoaded && !customerInitialized;
        const snapshot = {
          known: [...new Set([...entries.map(noticeKey), ...known])].slice(0, 300),
          read: firstCustomerLoad
            ? [...new Set([...customerEntries.map(noticeKey), ...previousRead])].slice(0, 300)
            : previousRead,
          managerInitialized: managerInitialized || managerLoaded,
          customerInitialized: customerInitialized || customerLoaded,
        };
        latest.current = snapshot;
        if (managerLoaded || customerLoaded) saveNoticeState(storageKey, snapshot);
        if (firstCustomerLoad) setRead(snapshot.read);
        setInbox(entries);

        if (received.length) {
          setNotice(received.length === 1
            ? `${isCustomerRequest(received[0]) ? "Nová poptávka od zákazníka" : "Nové nacenění od manažera"} · ${displayName(received[0])}`
            : `Nová upozornění k nacenění (${received.length})`);
          if (notifyPermission() === "granted") {
            try {
              const notification = new Notification("AutoVýkup", {
                body: received.length === 1 ? noticeLabel(received[0]) : "Nová upozornění k nacenění",
                tag: "autovykup-valuation",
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
      ...previous,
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
      aria-haspopup="dialog" aria-label={unread ? `Upozornění k nacenění, nepřečtené: ${unread}` : "Upozornění k nacenění"}>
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
    {open && <AppModal isOpen title={selected ? displayName(selected) : "Upozornění k nacenění"} onClose={() => setOpen(false)}>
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
            <button type="button" className="managerInboxRow" onClick={() => {
              markRead([entry]);
              if (isCustomerRequest(entry)) {
                setOpen(false);
                onOpenSource(entry);
              } else {
                setSelected(entry);
              }
            }}>
              <span><strong>{displayName(entry)}</strong>
                <small>{noticeLabel(entry)} · {sentTime.format(new Date(submittedAt(entry)))}{entry.requestNumber && ` · ${entry.requestNumber}`}</small>
              </span>
              {!readKeys.has(noticeKey(entry)) && <span className="matchCountBadge">Nové</span>}
            </button>
          </li>)}
        </ul> : <p>Zatím tu nejsou žádná upozornění.</p>}
      </div>}
    </AppModal>}
  </>;
}
