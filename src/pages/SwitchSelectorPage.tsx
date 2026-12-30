import { hero68DeviceManager, useHero68Device } from '../protocol/hero68/webhid';
import {
  matchesByteTechModel,
  readSupportedSwitchIds
} from '../protocol/hero68/switchCapabilities';
import { getBoard } from '../keyboard/registry';
import { witmodDeviceManager } from '../protocol/witmod/manager';
import { switchFirmwareId } from '../protocol/hero68/switchProfiles';
import { readHero75Units } from '../protocol/hero68/hero75';
import { SelectionActions } from '../app/components/SelectionActions';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { SwitchSelectorBoard } from '../app/components/SwitchSelectorBoard';
import { SwitchStemMenuIcon } from '../app/components/SwitchStemMenuIcon';
import { UndoRedoButtons } from '../app/components/UndoRedoButtons';
import { switchOptionsForModel, type SwitchOption, type SwitchTone } from '../app/switchAssets';
import { useT } from '../i18n';
import type { HeroDeviceModelId } from '../keyboard/devices';
export type SwitchSelectorPageProps = {
  model: HeroDeviceModelId;
  selectedKeys: Set<string>;
  hasSelection: boolean;
  allSelected: boolean;
  onToggleKey: (keyId: string) => void;
  onSelectKeys?: (nextKeys: Set<string>) => void;
  onSelectAll: () => void;
  onDiscardSelection: () => void;
  switchPreviewByKey: Record<string, string>;
  selectedSwitch: SwitchOption;
  switchProfileMixed: boolean;
  onAssignSwitchProfile: (switchId: SwitchTone) => void;
  switchSearch: string;
  onSwitchSearchChange: (search: string) => void;
  switchBrandFilter: string;
  onSwitchBrandFilterChange: (brand: string) => void;
  canSave: boolean;
  profileBusy: boolean;
  saveState: 'idle' | 'sent';
  onSave: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
};
export function SwitchSelectorPage({
  model,
  selectedKeys,
  hasSelection,
  allSelected,
  onToggleKey,
  onSelectKeys,
  onSelectAll,
  onDiscardSelection,
  switchPreviewByKey,
  selectedSwitch,
  switchProfileMixed,
  onAssignSwitchProfile,
  switchSearch,
  onSwitchSearchChange,
  switchBrandFilter,
  onSwitchBrandFilterChange,
  canSave,
  profileBusy,
  saveState,
  onSave,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo
}: SwitchSelectorPageProps) {
  const tr = useT();
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const brandFilterRef = useRef<HTMLDivElement>(null);
  const device = useHero68Device();
  const board = getBoard(model);
  const isByteTech = board.protocol === 'bytetech';
  const witmodIdentity = useSyncExternalStore(
    listener => witmodDeviceManager.subscribe(listener),
    () => witmodDeviceManager.identity,
    () => undefined
  );
  const witmodStatus = useSyncExternalStore(
    witmodDeviceManager.subscribe.bind(witmodDeviceManager),
    () => witmodDeviceManager.status,
    () => 'idle'
  );
  const isWitmod = board.protocol === 'witmod';
  const byteTechConnected = isByteTech && device.state === 'connected';
  const liveByteTech = byteTechConnected && matchesByteTechModel(device, model);
  const liveWitmod = isWitmod && witmodIdentity?.board.id === board.id;
  const wrongModel =
    (byteTechConnected && !liveByteTech) || (isWitmod && !!witmodIdentity && !liveWitmod);
  const live = liveByteTech || liveWitmod;
  const source = liveByteTech ? device : liveWitmod ? witmodIdentity : null;
  const [caps, setCaps] = useState<{
    source: unknown;
    ids: number[];
    precisionMm?: number;
    rtPrecisionMm?: number;
  } | null>(null);
  const [failedSource, setFailedSource] = useState<unknown>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    async function load() {
      const read = (packet: Uint8Array, zone: number) =>
        hero68DeviceManager.request(packet, 0x82, zone, 900);
      const ids = liveWitmod
        ? await witmodDeviceManager.readSupportedSwitches(model)
        : await readSupportedSwitchIds(read);
      const units = liveByteTech && model === 'hero75' ? await readHero75Units(read) : {};
      if (!cancelled) {
        setCaps({ source, ids, ...units });
        setFailedSource(null);
      }
    }
    void load().catch(() => {
      if (!cancelled) {
        setCaps(null);
        setFailedSource(source);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [source, liveByteTech, liveWitmod, model, retry]);
  const current = source && caps?.source === source ? caps : null;
  const blocked = wrongModel || (live && !current);
  const modelOptions = useMemo(() => {
    const options = switchOptionsForModel(model);
    if (blocked) return [];
    return live
      ? options.filter(option =>
          current?.ids.includes(
            isWitmod
              ? (board.switches.switches.find(sw => sw.id === option.id)?.firmwareId ?? -1)
              : switchFirmwareId(option.id)
          )
        )
      : options;
  }, [model, live, current, blocked, isWitmod, board]);
  const switchBrands = useMemo(
    () => Array.from(new Set(modelOptions.map(option => option.brand))),
    [modelOptions]
  );
  const activeBrand = switchBrands.includes(switchBrandFilter) ? switchBrandFilter : 'all';
  const filteredSwitchOptions = useMemo(
    () =>
      modelOptions.filter(option => {
        const matchesSearch =
          !switchSearch ||
          option.fullName.toLowerCase().includes(switchSearch.toLowerCase()) ||
          option.name.toLowerCase().includes(switchSearch.toLowerCase());
        return matchesSearch && (activeBrand === 'all' || option.brand === activeBrand);
      }),
    [modelOptions, switchSearch, activeBrand]
  );
  const brandFilterLabel = activeBrand === 'all' ? 'Filter by brand' : activeBrand;
  useEffect(() => {
    if (!brandMenuOpen) {
      return;
    }
    const closeBrandMenu = (event: MouseEvent | TouchEvent) => {
      if (!brandFilterRef.current?.contains(event.target as Node)) {
        setBrandMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeBrandMenu);
    document.addEventListener('touchstart', closeBrandMenu);
    return () => {
      document.removeEventListener('mousedown', closeBrandMenu);
      document.removeEventListener('touchstart', closeBrandMenu);
    };
  }, [brandMenuOpen]);
  return (
    <div className="page settings-page switch-selector-page page-enter">
      <div className="switch-page-actions">
        {onUndo && onRedo && (
          <UndoRedoButtons
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={onUndo}
            onRedo={onRedo}
            disabled={profileBusy}
            enableShortcuts
          />
        )}
        <button
          className="apply-button"
          onClick={onSave}
          disabled={!canSave || profileBusy || blocked}
        >
          {saveState === 'sent' ? tr('Saved') : tr('Save')}
        </button>
      </div>

      <section className="switch-selector-stage">
        <SwitchSelectorBoard
          model={model}
          selectedKeys={selectedKeys}
          onToggleKey={onToggleKey}
          onSelectKeys={onSelectKeys}
          switchImagesByKey={switchPreviewByKey}
        />
      </section>

      <div
        className={`selection-instruction switch-selection-instruction ${hasSelection ? 'has-selection' : ''}`}
      >
        {hasSelection
          ? tr(selectedKeys.size === 1 ? '{count} KEY SELECTED' : '{count} KEYS SELECTED', {
              count: selectedKeys.size
            })
          : tr('SELECT ONE OR MORE KEYS FIRST')}
      </div>

      <div className="switch-selector-heading-row">
        <h1>{tr('Switch Selector')}</h1>
        <SelectionActions
          hasSelection={hasSelection}
          allSelected={allSelected}
          onSelectAll={onSelectAll}
          onDiscardSelection={onDiscardSelection}
          deselectAllLabel
        />
      </div>

      <section className="switch-assignment-grid">
        <article className="settings-card switch-assignment-card">
          <div className="settings-card-head">
            <h2>{tr('Assign Switch Profiles')}</h2>
            {wrongModel ? (
              <p>
                {tr('Could not verify the connected keyboard model. Reconnect it and try again.')}
              </p>
            ) : live ? (
              <p role="status">
                {current ? (
                  <>
                    {board.label} ·{' '}
                    {current.precisionMm !== undefined && (
                      <>
                        AP {current.precisionMm} mm · RT {current.rtPrecisionMm} mm ·{' '}
                      </>
                    )}
                    {tr('Supported switch IDs')} {current.ids.join(', ')}
                  </>
                ) : failedSource === source ? (
                  <>
                    {tr('Could not read supported switches. No switch changes are allowed.')}{' '}
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        setCaps(null);
                        setFailedSource(null);
                        setRetry(value => value + 1);
                      }}
                    >
                      {tr('Retry')}
                    </button>
                  </>
                ) : (
                  tr('Reading supported switches from firmware…')
                )}
              </p>
            ) : (
              <p>
                {tr(
                  board.protocol === 'xsyd'
                    ? 'Four profiles verified in WIN68 HE MAX firmware v1.1.4.'
                    : 'Showing the model catalog. Connect the keyboard to verify firmware support.'
                )}
              </p>
            )}
            {isWitmod && (
              <p>
                {tr('Switch changes for this model are saved locally only.')}
                {(witmodStatus === 'error' || witmodStatus === 'unsupported') && (
                  <> {tr('Could not connect to the keyboard.')}</>
                )}
                {!witmodIdentity && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={witmodStatus === 'connecting'}
                      onClick={() => void witmodDeviceManager.connect()}
                    >
                      {tr('Read supported switches')}
                    </button>
                  </>
                )}
              </p>
            )}
            <p>
              {tr(
                'Select keys on the keyboard preview, then choose a calibration profile for your installed switches. The keyboard reports its saved profile IDs; it does not detect the physical switch model.'
              )}
            </p>
          </div>

          <div className="switch-toolbar">
            <label className="switch-search">
              <Search size={16} />
              <input
                type="text"
                value={switchSearch}
                onChange={e => onSwitchSearchChange(e.target.value)}
                placeholder={tr('Search for a switch profile')}
              />
            </label>

            <div className="switch-brand-filter" ref={brandFilterRef}>
              <button
                type="button"
                className={`brand-filter-trigger ${brandMenuOpen ? 'is-open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={brandMenuOpen}
                onClick={() => setBrandMenuOpen(open => !open)}
              >
                <span>{tr(brandFilterLabel)}</span>
                <ChevronDown size={16} />
              </button>

              {brandMenuOpen && (
                <div
                  className="brand-filter-menu"
                  role="listbox"
                  aria-label={tr('Filter switch profiles by brand')}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={activeBrand === 'all'}
                    className={activeBrand === 'all' ? 'is-selected' : ''}
                    onClick={() => {
                      onSwitchBrandFilterChange('all');
                      setBrandMenuOpen(false);
                    }}
                  >
                    {tr('All brands')}
                  </button>
                  {switchBrands.map(brand => (
                    <button
                      key={brand}
                      type="button"
                      role="option"
                      aria-selected={activeBrand === brand}
                      className={activeBrand === brand ? 'is-selected' : ''}
                      onClick={() => {
                        onSwitchBrandFilterChange(brand);
                        setBrandMenuOpen(false);
                      }}
                    >
                      {tr(brand)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="switch-profile-grid">
            {filteredSwitchOptions.map(option => (
              <button
                key={option.id}
                type="button"
                className={`switch-profile-card ${(!hasSelection || !switchProfileMixed) && option.id === selectedSwitch.id ? 'is-active' : ''}`}
                disabled={!hasSelection || profileBusy}
                title={!hasSelection ? tr('Select one or more keys first') : undefined}
                onClick={() => onAssignSwitchProfile(option.id)}
              >
                <span
                  className="switch-profile-thumb"
                  style={{
                    color: option.accent
                  }}
                >
                  {option.top ? (
                    <img src={option.top} alt={option.fullName} />
                  ) : (
                    <SwitchStemMenuIcon />
                  )}
                </span>
                <span className="switch-profile-brand">
                  <span>{tr(option.brand)}</span>
                  {option.note && <span>{option.note.replace(/ mm/g, '\u00a0mm')}</span>}
                </span>
                <strong>{option.fullName}</strong>
              </button>
            ))}
            {!filteredSwitchOptions.length && (
              <div className="switch-profile-empty">
                {tr(
                  blocked
                    ? 'Switch selection is unavailable until firmware support is verified.'
                    : !modelOptions.length
                      ? 'No known switch profiles match this firmware.'
                      : 'No switch profiles match the current search.'
                )}
              </div>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}
export default SwitchSelectorPage;
