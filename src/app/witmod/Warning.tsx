import { useEffect, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useI18n } from '../../i18n';
import { offlineBoards, type OfflineBoard } from '../../keyboard/registry/models/witmod';
import './warning.css';

export function Warning({
  board,
  onCancel,
  onContinue
}: {
  board?: OfflineBoard;
  onCancel: () => void;
  onContinue: (board: OfflineBoard) => void;
}) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="witmod-warning"
      aria-labelledby="wm-title"
      aria-describedby="wm-details"
      onCancel={onCancel}
    >
      <div>
        <TriangleAlert size={18} aria-hidden />
        {tr('Beta testing')}
      </div>
      <h2 id="wm-title">{board ? offlineBoards[0].label : tr('Possible WIN 68 HE detected')}</h2>
      <section id="wm-details">
        {!board && (
          <p>{tr('Several keyboards share this USB ID. Continue only if you have a WIN 68 HE.')}</p>
        )}
        <p>
          {tr(
            board?.id === 'win68HeKz'
              ? 'KZ profiles are available offline.'
              : 'Profiles save in this browser. Live Hall Beta requires WIN 68 HE firmware 3.14.30. Live Custom RGB is in development.'
          )}
        </p>
      </section>
      <footer>
        <button type="button" onClick={onCancel}>
          {tr('Go back')}
        </button>
        <button type="button" onClick={() => onContinue(offlineBoards[0])}>
          {tr('Open WIN 68 HE workspace')}
        </button>
      </footer>
    </dialog>
  );
}
