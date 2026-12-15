import { CircleHelp, Keyboard, Settings } from 'lucide-react';
import logo from '../../assets/openhero68-logo.png';
import { BRAND } from '../../brand';
import { useT } from '../../i18n';
import { RailItem } from './RailItem';

type Rail = 'keyboard' | 'settings' | 'help';
export function AppRail({
  activeRail,
  onSelectRail
}: {
  activeRail: Rail;
  onSelectRail: (rail: Rail) => void;
}) {
  const tr = useT();
  return (
    <aside className="rail">
      <div className="brand-mark">
        <img src={logo} alt={BRAND.displayName} />
      </div>
      <div className="rail-stack">
        <RailItem
          icon={<Keyboard size={22} />}
          label={tr('Keyboard')}
          active={activeRail === 'keyboard'}
          onClick={() => onSelectRail('keyboard')}
        />
        <RailItem
          icon={<Settings size={22} />}
          label={tr('Settings')}
          active={activeRail === 'settings'}
          onClick={() => onSelectRail('settings')}
        />
        <RailItem
          icon={<CircleHelp size={22} />}
          label={tr('Help')}
          active={activeRail === 'help'}
          onClick={() => onSelectRail('help')}
        />
      </div>
    </aside>
  );
}
