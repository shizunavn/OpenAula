import { useI18n } from '../../i18n';
import { ALL_DEVICE_MODELS, type HeroDeviceModelId } from '../../keyboard/devices';
import { offlineBoards } from '../../keyboard/registry';
import { AppSelect } from './AppSelect';

type KeyboardModel = HeroDeviceModelId | 'win68He';

export function KeyboardModelSelect({
  model,
  disabled,
  onSelect
}: {
  model: KeyboardModel;
  disabled?: boolean;
  onSelect: (model: KeyboardModel) => void;
}) {
  const { tr } = useI18n();
  return (
    <AppSelect<KeyboardModel>
      className="device-model-select"
      label={tr('Keyboard model')}
      value={model === 'win68' ? 'win68HeMax' : model}
      onChange={onSelect}
      options={[
        ...ALL_DEVICE_MODELS.map(option => ({
          value: option.id,
          label: option.label,
          meta: option.layout
        })),
        {
          value: 'win68He',
          label: offlineBoards[0].label + ' · ' + tr('Beta testing'),
          meta: '65%'
        }
      ]}
      disabled={disabled}
    />
  );
}
