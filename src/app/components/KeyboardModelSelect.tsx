import { useI18n } from '../../i18n';
import { ALL_DEVICE_MODELS, type HeroDeviceModelId } from '../../keyboard/devices';
import { getBoard } from '../../keyboard/registry';
import { AppSelect } from './AppSelect';

export function KeyboardModelSelect({
  model,
  disabled,
  onSelect
}: {
  model: HeroDeviceModelId;
  disabled?: boolean;
  onSelect: (model: HeroDeviceModelId) => void;
}) {
  const { tr } = useI18n();
  return (
    <AppSelect<HeroDeviceModelId>
      className="device-model-select"
      label={tr('Keyboard model')}
      value={model === 'win68' ? 'win68HeMax' : model}
      onChange={onSelect}
      options={ALL_DEVICE_MODELS.map(option => ({
        value: option.id,
        label:
          getBoard(option.id).localOnly || option.id === 'win60Se'
            ? `${option.label} · ${tr('Beta testing')}`
            : option.label,
        meta: option.layout
      }))}
      disabled={disabled}
    />
  );
}
