import { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import AppModal from '../components/ui/AppModal.jsx';
import ManagerValuationResult from './ManagerValuationResult.jsx';
import './sharing.css';

export default function ManagerValuationButton({ vehicleName, submissions }) {
  const [open, setOpen] = useState(false);
  if (!submissions?.length) return null;

  return <div className="managerValuationControl" onClick={event => event.stopPropagation()}>
    <button type="button" className="primary outline managerValuationButton"
      title="Otevřít nacenění od manažera" aria-label={`Otevřít nacenění od manažera pro ${vehicleName}`}
      onClick={() => setOpen(true)}>
      <ClipboardCheck size={18} aria-hidden="true" />
      {submissions.length > 1 && <span aria-hidden="true">{submissions.length}</span>}
    </button>
    {open && <AppModal isOpen title="Odeslané nacenění manažera" onClose={() => setOpen(false)}>
      <div className="vehicleShareEditor">
        <h3>{vehicleName}</h3>
        {submissions.map(({ id, submission }) => (
          <div className="managerValuationEntry" key={id}><ManagerValuationResult submission={submission} /></div>
        ))}
      </div>
    </AppModal>}
  </div>;
}
